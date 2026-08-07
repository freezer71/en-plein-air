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

/**
 * Filtres actifs transmis verbatim à la requête bbox : la couche d'emprise
 * montre le même sous-ensemble que la liste. Inclut `q` et `effort` (l'API
 * les supporte en mode bbox — amendement de la revue du chantier bbox), en
 * plus des tranches numériques et de la boucle. Valeurs en chaînes d'URL,
 * l'API valide côté serveur.
 */
export interface BBoxFilters {
  q?: string;
  effort?: string;
  lmin?: string;
  lmax?: string;
  dmin?: string;
  dmax?: string;
  amin?: string;
  amax?: string;
  loop?: string;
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

/**
 * Géométrie de la capsule canvas, en pixels PHYSIQUES de l'image — l'espace
 * dans lequel MapLibre interprète stretchX/stretchY/content (indépendant de
 * `pixelRatio`, qui ne fait que dire à MapLibre de l'afficher deux fois plus
 * petit en px CSS). Capsule = rectangle central + deux demi-cercles.
 */
/** Netteté sur écrans retina : dessinée 2x, réduite à l'affichage par MapLibre. */
const PILL_PIXEL_RATIO = 2;
/** Rayon des bouts arrondis = moitié de la hauteur (capsule pleine, 11 px CSS). */
const PILL_CAP_RADIUS = 22;
/** Largeur de la bande centrale étirable (6 px CSS) : le texte grandit dessus. */
const PILL_STRETCH_WIDTH = 12;
const PILL_BORDER_WIDTH = 3;
/**
 * Marge intérieure autour du tracé : `ctx.stroke()` centre le liseré sur le
 * chemin (moitié dedans, moitié dehors) — sans cette marge, la moitié
 * extérieure sortirait du canvas et serait rognée sans anti-aliasing.
 * >= moitié du liseré (1,5) + une marge de confort.
 */
const PILL_MARGIN = 4;
/**
 * Demi-largeur de la bande verticale étirable, centrée sur la mi-hauteur de
 * la capsule. `icon-text-fit: "both"` recalcule TOUJOURS la hauteur de
 * l'icône depuis la bbox du texte + padding (jamais clampée à la hauteur
 * naturelle, vérifié dans le fitting MapLibre) : une zone stretchY couvrant
 * toute la hauteur déformerait la courbure des capuchons à CHAQUE rendu.
 * Réduite à une tranche fine, au niveau où le contour de la capsule est
 * quasi plat (tangente horizontale au centre des demi-cercles), la légère
 * variation de hauteur y reste imperceptible sans jamais toucher la
 * courbure elle-même.
 */
const PILL_STRETCH_Y_HALF = 2;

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
  const capsuleWidth = PILL_CAP_RADIUS * 2 + PILL_STRETCH_WIDTH;
  const capsuleHeight = PILL_CAP_RADIUS * 2;
  const width = capsuleWidth + PILL_MARGIN * 2;
  const height = capsuleHeight + PILL_MARGIN * 2;
  const left = PILL_MARGIN;
  const top = PILL_MARGIN;
  const right = width - PILL_MARGIN;
  const bottom = height - PILL_MARGIN;
  const radius = PILL_CAP_RADIUS;

  for (let level = 1; level <= 5; level += 1) {
    const id = `epa-pill-${level}`;
    if (map.hasImage(id)) continue;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;

    // Capsule pleinement arrondie, décalée de PILL_MARGIN pour laisser la
    // place au liseré (centré sur le tracé, moitié intérieure/extérieure).
    ctx.beginPath();
    ctx.moveTo(left + radius, top);
    ctx.lineTo(right - radius, top);
    ctx.arc(right - radius, top + radius, radius, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(left + radius, bottom);
    ctx.arc(left + radius, top + radius, radius, Math.PI / 2, -Math.PI / 2);
    ctx.closePath();
    ctx.fillStyle = EFFORT_LEVELS[level]?.bg ?? EFFORT_LEVELS[3]!.bg;
    ctx.fill();
    ctx.lineWidth = PILL_BORDER_WIDTH;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();

    // Bouts arrondis exclus de l'étirement horizontal ; seule la bande
    // centrale grandit avec le texte.
    const stretchXStart = left + radius;
    const stretchXEnd = right - radius;
    // Bande verticale étirable réduite à une tranche fine centrée sur la
    // mi-hauteur (voir PILL_STRETCH_Y_HALF) : jamais la courbure des
    // capuchons, qui restent à hauteur naturelle quel que soit l'étirement.
    const midY = height / 2;
    map.addImage(id, ctx.getImageData(0, 0, width, height), {
      pixelRatio: PILL_PIXEL_RATIO,
      stretchX: [[stretchXStart, stretchXEnd]],
      stretchY: [[midY - PILL_STRETCH_Y_HALF, midY + PILL_STRETCH_Y_HALF]],
      content: [
        stretchXStart,
        top + PILL_BORDER_WIDTH,
        stretchXEnd,
        bottom - PILL_BORDER_WIDTH,
      ],
    });
  }
}

export class TrailsBBoxLayer implements maplibregl.IControl {
  private map?: maplibregl.Map;
  private excludeIds: Set<string>;
  private onPick: (trail: BBoxTrail) => void;
  private filters: BBoxFilters;
  private trails = new Map<string, BBoxTrail>();
  private abort?: AbortController;
  private moveTimer?: ReturnType<typeof setTimeout>;
  private onStyleLoad?: () => void;
  private onMoveEnd?: () => void;

  constructor(options: {
    excludeIds: Set<string>;
    onPick: (trail: BBoxTrail) => void;
    filters?: BBoxFilters;
  }) {
    this.excludeIds = options.excludeIds;
    this.onPick = options.onPick;
    this.filters = options.filters ?? {};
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

  /**
   * Remplace les filtres actifs et recharge immédiatement la vue courante :
   * la couche d'emprise reflète le nouveau sous-ensemble sans attendre le
   * prochain déplacement de carte.
   */
  setFilters(filters: BBoxFilters): void {
    this.filters = filters;
    void this.loadViewport();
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
    // Filtres actifs ajoutés verbatim à la requête bbox (valeurs vides omises).
    const query = new URLSearchParams({ bbox });
    for (const [key, value] of Object.entries(this.filters)) {
      if (value) query.set(key, value);
    }
    try {
      const res = await fetch(`${API_URL}/trails?${query.toString()}`, { signal: abort.signal });
      if (!res.ok) return;
      const data = (await res.json()) as { trails?: BBoxTrail[] };
      this.trails = new Map((data.trails ?? []).map((t) => [t.id, t]));
      this.syncSource();
    } catch {
      // Requête annulée ou réseau indisponible : la vue suivante réessaiera.
    }
  }
}
