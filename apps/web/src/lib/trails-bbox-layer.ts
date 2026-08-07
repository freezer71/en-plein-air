import type * as GeoJSON from "geojson";
import maplibregl from "maplibre-gl";

import { EFFORT_LEVELS } from "@/components/effort-badge";

/**
 * Couche « sentiers de la vue » : à chaque déplacement de carte (débouncé),
 * une requête GET /trails?bbox=<vue> remplace la source — jusqu'à 250
 * sentiers triés par longueur décroissante (les GR émergent au dézoom).
 * Rendu en points `circle` (couleur = effort) sous les marqueurs-pilules de
 * la page courante ; les sentiers déjà en pilule sont exclus (dédup par id).
 * Pas de tuiles ni de cache : les réponses sont légères, la simplicité prime.
 */

const API_URL =
  process.env.NEXT_PUBLIC_EPA_API_URL ?? "http://localhost:8781/v1";

const SOURCE_ID = "epa-bbox-trails";
const LAYER_ID = "epa-bbox-trails-dots";
/** Halo blanc sous le point : lisible sur fond IGN chargé comme sur libre. */
const HALO_LAYER_ID = "epa-bbox-trails-halo";
const DEBOUNCE_MS = 400;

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
      this.createLayers();
      this.syncSource();
    };
    map.on("style.load", this.onStyleLoad);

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
      /* fixe : halo blanc, détache le point du fond quel que soit le thème */
      paint: { "circle-radius": 7, "circle-color": "#ffffff", "circle-opacity": 0.9 },
    });
    map.addLayer({
      id: LAYER_ID,
      type: "circle",
      source: SOURCE_ID,
      paint: { "circle-radius": 5, "circle-color": effortColorExpression },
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
        properties: trail as unknown as GeoJSON.GeoJsonProperties,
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
