import type * as GeoJSON from "geojson";
import maplibregl from "maplibre-gl";

import { formatKmValue } from "@epa/core";

import { EFFORT_LEVELS } from "@/components/effort-badge";

/**
 * Couche « sentiers de la vue » : à chaque déplacement de carte (débouncé),
 * une requête GET /trails?bbox=<vue> remplace la source — jusqu'à 250
 * sentiers triés par longueur décroissante (les GR émergent au dézoom).
 * En dessous du zoom 10 : points `circle` (couleur = effort) sous les
 * marqueurs-pilules DOM de la page courante. À partir du zoom 10 : pilules
 * canvas « x,x km » (même lecture que les marqueurs DOM), rendues en couche
 * `symbol` — moins coûteux que du DOM sur une vue dense de sentiers.
 * Les sentiers déjà en pilule DOM sont exclus (dédup par id).
 * Pas de tuiles ni de cache : les réponses sont légères, la simplicité prime.
 */

const API_URL =
  process.env.NEXT_PUBLIC_EPA_API_URL ?? "http://localhost:8781/v1";

const SOURCE_ID = "epa-bbox-trails";
const LAYER_ID = "epa-bbox-trails-dots";
/** Halo blanc sous le point : lisible sur fond IGN chargé comme sur libre. */
const HALO_LAYER_ID = "epa-bbox-trails-halo";
const PILLS_LAYER_ID = "epa-bbox-trails-pills";
const DEBOUNCE_MS = 400;
/** Zoom où les points cèdent la place aux pilules étiquetées. */
const PILL_ZOOM = 10;

export interface BBoxTrail {
  id: string;
  slug: string;
  name: string;
  lengthM: number;
  ascentM?: number;
  effortLevel?: number;
  startLat?: number;
  startLng?: number;
}

/** Couleur par effort — littéraux WebGL, mêmes teintes que les pilules. */
const effortColorExpression: maplibregl.ExpressionSpecification = [
  "match",
  ["get", "effortLevel"],
  1, EFFORT_LEVELS[1]!.bg,
  2, EFFORT_LEVELS[2]!.bg,
  3, EFFORT_LEVELS[3]!.bg,
  4, EFFORT_LEVELS[4]!.bg,
  5, EFFORT_LEVELS[5]!.bg,
  EFFORT_LEVELS[3]!.bg,
];

/** Hauteur logique (px CSS) de la capsule canvas — fixe, pleinement arrondie. */
const PILL_HEIGHT = 22;
const PILL_CAP_RADIUS = PILL_HEIGHT / 2;
/** Largeur logique de la bande centrale étirable (le texte grandit dessus). */
const PILL_STRETCH_WIDTH = 6;
const PILL_BORDER_WIDTH = 1.5;
/** Netteté sur écrans retina : dessinée 2x, réduite à l'affichage par MapLibre. */
const PILL_PIXEL_RATIO = 2;

/**
 * Recense les fontes déclarées par les couches symbol du style courant et en
 * choisit une pour nos labels de pilules — le glyphs server d'un style ne
 * sait servir que SES fontes ; en demander une absente casse silencieusement
 * le rendu du texte (aucune erreur console). Préfère une variante « Bold » ;
 * à défaut la première fonte trouvée ; fallback si le style ne déclare
 * aucune couche symbol (improbable pour liberty/Plan IGN, mais possible si
 * l'un des deux évolue).
 */
function pickTextFont(map: maplibregl.Map): string[] {
  const fonts = new Set<string>();
  try {
    for (const layer of map.getStyle()?.layers ?? []) {
      const value = (layer as { layout?: { "text-font"?: unknown } }).layout?.["text-font"];
      if (Array.isArray(value)) {
        for (const font of value) if (typeof font === "string") fonts.add(font);
      }
    }
  } catch {
    // Style pas encore interrogeable (bascule en cours) : fallback ci-dessous.
  }
  const bold = [...fonts].find((f) => f.includes("Bold"));
  return [bold ?? [...fonts][0] ?? "Noto Sans Bold"];
}

/**
 * Ajoute au sprite les 5 capsules canvas (une par niveau d'effort),
 * étirables horizontalement via stretchX/content : le label pousse la
 * capsule sans déformer ses bouts pleinement arrondis. Idempotent (`hasImage`)
 * — une bascule de fond purge le sprite entier, chaque "style.load" le
 * repeuple avant que les couches ne référencent ces images.
 */
function addPillImages(map: maplibregl.Map): void {
  const width = Math.round((PILL_CAP_RADIUS * 2 + PILL_STRETCH_WIDTH) * PILL_PIXEL_RATIO);
  const height = Math.round(PILL_HEIGHT * PILL_PIXEL_RATIO);
  const radius = height / 2;
  const border = PILL_BORDER_WIDTH * PILL_PIXEL_RATIO;

  for (let level = 1; level <= 5; level += 1) {
    const id = `epa-pill-${level}`;
    if (map.hasImage(id)) continue;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;

    // Capsule pleinement arrondie : rectangle central + deux demi-cercles.
    ctx.beginPath();
    ctx.moveTo(radius, 0);
    ctx.lineTo(width - radius, 0);
    ctx.arc(width - radius, radius, radius, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(radius, height);
    ctx.arc(radius, radius, radius, Math.PI / 2, -Math.PI / 2);
    ctx.closePath();
    ctx.fillStyle = EFFORT_LEVELS[level]?.bg ?? EFFORT_LEVELS[3]!.bg;
    ctx.fill();
    ctx.lineWidth = border;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();

    // Bouts arrondis exclus de l'étirement ; seule la bande centrale grandit.
    const stretchMargin = radius;
    map.addImage(id, ctx.getImageData(0, 0, width, height), {
      pixelRatio: PILL_PIXEL_RATIO,
      stretchX: [[stretchMargin, width - stretchMargin]],
      stretchY: [[border, height - border]],
      content: [stretchMargin, border, width - stretchMargin, height - border],
    });
  }
}

export class TrailsBBoxLayer implements maplibregl.IControl {
  private map?: maplibregl.Map;
  private excludeIds: Set<string>;
  private onPick: (trail: BBoxTrail) => void;
  private trails = new Map<string, BBoxTrail>();
  private abort?: AbortController;
  private moveTimer?: ReturnType<typeof setTimeout>;
  private onStyleLoad?: () => void;
  private onMoveEnd?: () => void;

  constructor(options: { excludeIds: Set<string>; onPick: (trail: BBoxTrail) => void }) {
    this.excludeIds = options.excludeIds;
    this.onPick = options.onPick;
  }

  onAdd(map: maplibregl.Map): HTMLElement {
    this.map = map;

    this.onStyleLoad = () => {
      // Ordre impératif : le sprite est purgé à chaque bascule de fond, les
      // couches qui référencent "epa-pill-N" doivent le retrouver déjà peuplé.
      addPillImages(map);
      this.createLayers();
      this.syncSource();
    };
    map.on("style.load", this.onStyleLoad);
    // Filet pour un ajout tardif du contrôle (le style aurait alors déjà fini
    // de charger et "style.load" ne refirerait plus) : aujourd'hui toujours
    // ajouté avant le chargement initial, mais sans dépendre de cet ordre.
    if (map.isStyleLoaded()) this.onStyleLoad();

    map.on("click", LAYER_ID, (e) => {
      const props = e.features?.[0]?.properties as BBoxTrail | undefined;
      if (props?.slug) this.onPick(props);
    });
    map.on("mouseenter", LAYER_ID, () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", LAYER_ID, () => {
      map.getCanvas().style.cursor = "";
    });

    // Mêmes handlers sur la couche pilules (zoom ≥ 10) : un sentier cliquable
    // en point l'est toujours une fois affiché en pilule étiquetée.
    map.on("click", PILLS_LAYER_ID, (e) => {
      const props = e.features?.[0]?.properties as BBoxTrail | undefined;
      if (props?.slug) this.onPick(props);
    });
    map.on("mouseenter", PILLS_LAYER_ID, () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", PILLS_LAYER_ID, () => {
      map.getCanvas().style.cursor = "";
    });

    this.onMoveEnd = () => {
      clearTimeout(this.moveTimer);
      this.moveTimer = setTimeout(() => void this.loadViewport(), DEBOUNCE_MS);
    };
    map.on("moveend", this.onMoveEnd);
    void this.loadViewport();

    // Contrôle sans UI : conteneur vide requis par l'interface IControl.
    const container = document.createElement("div");
    container.className = "maplibregl-ctrl";
    return container;
  }

  /**
   * Remplace la liste d'exclusion (ids des sentiers déjà affichés en pilule
   * par la page courante) et resynchronise la source. Appelé à chaque
   * nouvelle page de résultats : la carte, créée une seule fois, met à jour
   * la dédup sans recréer la couche.
   */
  setExcludeIds(ids: Set<string>): void {
    this.excludeIds = ids;
    this.syncSource();
  }

  onRemove(): void {
    clearTimeout(this.moveTimer);
    this.abort?.abort();
    if (this.map && this.onStyleLoad) this.map.off("style.load", this.onStyleLoad);
    if (this.map && this.onMoveEnd) this.map.off("moveend", this.onMoveEnd);
    this.map = undefined;
  }

  private createLayers(): void {
    const map = this.map;
    if (!map || map.getSource(SOURCE_ID)) return;
    map.addSource(SOURCE_ID, {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
    map.addLayer({
      id: HALO_LAYER_ID,
      type: "circle",
      source: SOURCE_ID,
      maxzoom: PILL_ZOOM,
      /* fixe : halo blanc, détache le point du fond quel que soit le thème */
      paint: { "circle-radius": 7, "circle-color": "#ffffff", "circle-opacity": 0.9 },
    });
    map.addLayer({
      id: LAYER_ID,
      type: "circle",
      source: SOURCE_ID,
      maxzoom: PILL_ZOOM,
      paint: { "circle-radius": 5, "circle-color": effortColorExpression },
    });
    map.addLayer({
      id: PILLS_LAYER_ID,
      type: "symbol",
      source: SOURCE_ID,
      minzoom: PILL_ZOOM,
      layout: {
        "icon-image": ["concat", "epa-pill-", ["to-string", ["get", "effort"]]],
        "icon-text-fit": "both",
        "icon-text-fit-padding": [3, 8, 3, 8],
        "text-field": ["get", "label"],
        "text-size": 12,
        "text-font": pickTextFont(map),
        // Pas de text-allow-overlap : les collisions masquent des pilules
        // plutôt que de les superposer illisibles. Les plus longs sentiers
        // gagnent la place (mêmes têtes d'affiche qu'au dézoom).
        "symbol-sort-key": ["*", -1, ["get", "lengthM"]],
      },
      paint: {
        /* fixe : texte blanc sur capsule pleine couleur, WebGL exige un littéral */
        "text-color": "#ffffff",
      },
    });
  }

  private syncSource(): void {
    const map = this.map;
    if (!map) return;
    const source = map.getSource(SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    const features: GeoJSON.Feature[] = [];
    for (const trail of this.trails.values()) {
      if (this.excludeIds.has(trail.id)) continue;
      if (trail.startLat == null || trail.startLng == null) continue;
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [trail.startLng, trail.startLat] },
        properties: {
          ...trail,
          // Précalculés pour la couche pilules : même rendu que les pilules
          // DOM (virgule française), effort par défaut si absent en amont.
          label: `${formatKmValue(trail.lengthM)} km`,
          effort: trail.effortLevel ?? 3,
          lengthM: trail.lengthM,
        } as unknown as GeoJSON.GeoJsonProperties,
      });
    }
    source?.setData({ type: "FeatureCollection", features });
  }

  private async loadViewport(): Promise<void> {
    const map = this.map;
    if (!map) return;
    const b = map.getBounds();
    const bbox = [
      Math.max(-180, b.getWest()),
      Math.max(-90, b.getSouth()),
      Math.min(180, b.getEast()),
      Math.min(90, b.getNorth()),
    ]
      .map((v) => v.toFixed(4))
      .join(",");
    this.abort?.abort();
    const abort = new AbortController();
    this.abort = abort;
    try {
      const res = await fetch(`${API_URL}/trails?bbox=${bbox}`, { signal: abort.signal });
      if (!res.ok) return;
      const data = (await res.json()) as { trails?: BBoxTrail[] };
      this.trails = new Map((data.trails ?? []).map((t) => [t.id, t]));
      this.syncSource();
    } catch {
      // Requête annulée ou réseau indisponible : la vue suivante réessaiera.
    }
  }
}
