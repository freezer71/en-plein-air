import type * as GeoJSON from "geojson";
import maplibregl from "maplibre-gl";

import { iconSvgMarkup } from "@epa/core";

import { t } from "@/lib/i18n";
import { resolvedThemeFromDom } from "@/lib/theme";

/**
 * Couche « zones réglementées bivouac » : polygones servis par l'API
 * (GET /zones-bivouac?bbox=…) et peints par statut — rouge : interdit,
 * orange : réglementé, gris : aire d'adhésion (information).
 *
 * Chargement par tuiles : le bbox de la vue est snappé vers l'extérieur sur
 * une grille de 0,5°, chaque tuile snappée n'est demandée qu'une fois (l'API
 * refuse de toute façon les emprises > 4 deg², cf. openapi.yaml). Les
 * features de toutes les tuiles sont fusionnées par id dans une source
 * unique.
 */

const API_URL =
  process.env.NEXT_PUBLIC_EPA_API_URL ?? "http://localhost:8781/v1";

const STORAGE_KEY = "epa.zonesEnabled";
const SOURCE_ID = "epa-zones";
const FILL_LAYER_ID = "epa-zones-fill";
const LINE_LAYER_ID = "epa-zones-line";
/** En dessous, la couche serait illisible et les emprises trop vastes. */
const MIN_ZOOM = 7;
/** Pas de la grille de chargement, en degrés. */
const GRID_DEG = 0.5;
/** Refus silencieux au-delà : même plafond que l'API (4 deg²). */
const MAX_FETCH_DEG2 = 4;

/** Couleurs par statut (canvas WebGL → littéraux obligatoires). */
export const ZONE_COLORS: Record<string, string> = {
  interdit: "#c0392b",
  reglemente: "#e67e22",
  info: "#6b7280",
};

const statutColorExpression: maplibregl.ExpressionSpecification = [
  "match",
  ["get", "statut"],
  "interdit",
  ZONE_COLORS.interdit,
  "reglemente",
  ZONE_COLORS.reglemente,
  ZONE_COLORS.info,
];

function storedEnabled(): boolean {
  if (typeof window === "undefined") return false;
  // Visible par défaut : c'est une information de légalité, pas un habillage
  // optionnel — seul un « 0 » explicite (l'utilisateur a masqué) la coupe.
  return window.localStorage.getItem(STORAGE_KEY) !== "0";
}

/** Snap d'un bbox vers l'extérieur sur la grille (clés de cache stables). */
export function snapBBox(b: {
  west: number;
  south: number;
  east: number;
  north: number;
}): [number, number, number, number] {
  return [
    Math.floor(b.west / GRID_DEG) * GRID_DEG,
    Math.floor(b.south / GRID_DEG) * GRID_DEG,
    Math.ceil(b.east / GRID_DEG) * GRID_DEG,
    Math.ceil(b.north / GRID_DEG) * GRID_DEG,
  ];
}

interface ZoneFeature {
  type: "Feature";
  geometry: GeoJSON.Geometry;
  properties: {
    id: string;
    statut: string;
    nomSite: string;
    regle: string;
    urlOfficielle?: string;
    urlFiche?: string;
  };
}

/**
 * Contrôle MapLibre d'activation de la couche zones, persistée en
 * localStorage. À ajouter APRÈS MapStyleToggle et AVANT le
 * `map.on("style.load")` du composant : les couches zones sont ainsi
 * recréées à chaque bascule de fond, sous le tracé du sentier.
 */
export class ZonesToggle implements maplibregl.IControl {
  private enabled = storedEnabled();
  private map?: maplibregl.Map;
  private container?: HTMLDivElement;
  private button?: HTMLButtonElement;
  private legend?: HTMLDivElement;
  private popup?: maplibregl.Popup;
  /** Tuiles snappées déjà chargées (clé bbox) et features fusionnées par id. */
  private loadedTiles = new Set<string>();
  private features = new Map<string, ZoneFeature>();
  private pending = new Set<string>();
  private onStyleLoad?: () => void;
  private onMoveEnd?: () => void;
  private moveTimer?: ReturnType<typeof setTimeout>;

  onAdd(map: maplibregl.Map): HTMLElement {
    this.map = map;

    this.onStyleLoad = () => {
      this.createLayers();
      this.syncSource();
    };
    map.on("style.load", this.onStyleLoad);

    // Une seule inscription : MapLibre délègue par id de couche, et ces
    // écouteurs survivent aux setStyle (contrairement aux couches elles-mêmes,
    // recréées par createLayers à chaque "style.load").
    map.on("click", FILL_LAYER_ID, (e) => this.openPopup(e));
    map.on("mouseenter", FILL_LAYER_ID, () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", FILL_LAYER_ID, () => {
      map.getCanvas().style.cursor = "";
    });

    // Chargement débouncé : le snap 0,5° absorbe les micro-déplacements,
    // le debounce évite de spammer pendant une animation de caméra.
    this.onMoveEnd = () => {
      if (!this.enabled) return;
      clearTimeout(this.moveTimer);
      this.moveTimer = setTimeout(() => void this.loadVisibleTiles(), 400);
    };
    map.on("moveend", this.onMoveEnd);

    const container = document.createElement("div");
    container.className = "maplibregl-ctrl maplibregl-ctrl-group";
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("data-testid", "map-zones-toggle");
    button.style.width = "auto";
    button.style.padding = "0 10px";
    button.style.font = "700 11px var(--font-archivo), sans-serif";
    button.addEventListener("click", () => {
      this.enabled = !this.enabled;
      try {
        window.localStorage.setItem(STORAGE_KEY, this.enabled ? "1" : "0");
      } catch {
        // Stockage indisponible (navigation privée) : bascule non persistée.
      }
      this.syncButton();
      this.syncVisibility();
      this.syncLegend();
      if (this.enabled) void this.loadVisibleTiles();
    });
    container.appendChild(button);
    this.button = button;
    this.container = container;
    this.syncButton();

    // Légende des couleurs, posée dans le coin bas-gauche de la carte (le
    // wordmark MapLibre n'existe pas sur le web, le coin est libre) — sans
    // elle, les aplats rouge/orange sont muets.
    const legend = document.createElement("div");
    legend.setAttribute("data-testid", "zones-legend");
    legend.style.cssText = [
      "position:absolute",
      "bottom:8px",
      "left:8px",
      "z-index:1",
      "pointer-events:none",
      "background:var(--paper-raised, #fff)",
      "border:1px solid var(--contour, #ddd)",
      "border-radius:8px",
      "padding:5px 8px",
      "font:500 11px var(--font-archivo), sans-serif",
      "color:var(--ink-soft, #555)",
      "display:flex",
      "flex-direction:column",
      "gap:2px",
    ].join(";");
    for (const [color, label] of [
      [ZONE_COLORS.interdit, t("regulation.legendInterdit")],
      [ZONE_COLORS.reglemente, t("regulation.legendReglemente")],
      [ZONE_COLORS.info, t("regulation.legendInfo")],
    ] as const) {
      const row = document.createElement("span");
      row.style.cssText = "display:flex;align-items:center;gap:6px";
      const dot = document.createElement("span");
      dot.style.cssText = `width:8px;height:8px;border-radius:4px;background:${color}`;
      row.appendChild(dot);
      row.appendChild(document.createTextNode(label));
      legend.appendChild(row);
    }
    map.getContainer().appendChild(legend);
    this.legend = legend;
    this.syncLegend();

    if (this.enabled) void this.loadVisibleTiles();
    return container;
  }

  onRemove(): void {
    clearTimeout(this.moveTimer);
    if (this.map && this.onStyleLoad) this.map.off("style.load", this.onStyleLoad);
    if (this.map && this.onMoveEnd) this.map.off("moveend", this.onMoveEnd);
    this.popup?.remove();
    this.legend?.remove();
    this.container?.remove();
    this.map = undefined;
    this.container = undefined;
    this.button = undefined;
    this.legend = undefined;
  }

  private syncButton(): void {
    if (!this.button) return;
    this.button.innerHTML = iconSvgMarkup("tente", { size: 18, color: "var(--ink)" });
    this.button.title = this.enabled ? t("map.zonesOff") : t("map.zonesOn");
    this.button.setAttribute("aria-pressed", String(this.enabled));
    this.button.style.opacity = this.enabled ? "1" : "0.55";
  }

  /** Crée source + couches sur le style courant (refait à chaque bascule). */
  private createLayers(): void {
    const map = this.map;
    if (!map || map.getSource(SOURCE_ID)) return;
    map.addSource(SOURCE_ID, {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
    const dark = resolvedThemeFromDom() === "dark";
    map.addLayer({
      id: FILL_LAYER_ID,
      type: "fill",
      source: SOURCE_ID,
      minzoom: MIN_ZOOM,
      layout: { visibility: this.enabled ? "visible" : "none" },
      paint: {
        "fill-color": statutColorExpression,
        "fill-opacity": dark ? 0.25 : 0.18,
      },
    });
    map.addLayer({
      id: LINE_LAYER_ID,
      type: "line",
      source: SOURCE_ID,
      minzoom: MIN_ZOOM,
      layout: { visibility: this.enabled ? "visible" : "none" },
      paint: {
        "line-color": statutColorExpression,
        "line-width": 1.5,
        "line-opacity": 0.5,
      },
    });
  }

  private syncLegend(): void {
    if (this.legend) this.legend.style.display = this.enabled ? "flex" : "none";
  }

  private syncVisibility(): void {
    const map = this.map;
    if (!map || !map.getLayer(FILL_LAYER_ID)) return;
    const visibility = this.enabled ? "visible" : "none";
    map.setLayoutProperty(FILL_LAYER_ID, "visibility", visibility);
    map.setLayoutProperty(LINE_LAYER_ID, "visibility", visibility);
    if (!this.enabled) this.popup?.remove();
  }

  private syncSource(): void {
    const map = this.map;
    if (!map) return;
    const source = map.getSource(SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    source?.setData({
      type: "FeatureCollection",
      features: [...this.features.values()],
    } as GeoJSON.FeatureCollection);
  }

  private async loadVisibleTiles(): Promise<void> {
    const map = this.map;
    if (!map || map.getZoom() < MIN_ZOOM) return;
    const bounds = map.getBounds();
    const [w, s, e, n] = snapBBox({
      west: bounds.getWest(),
      south: bounds.getSouth(),
      east: bounds.getEast(),
      north: bounds.getNorth(),
    });
    // Vue snappée trop vaste (dézoom extrême sur écran large) : on attend un
    // zoom plus serré plutôt que d'essuyer un 400 de l'API.
    if ((e - w) * (n - s) > MAX_FETCH_DEG2) return;
    const key = `${w},${s},${e},${n}`;
    if (this.loadedTiles.has(key) || this.pending.has(key)) return;
    this.pending.add(key);
    try {
      const res = await fetch(`${API_URL}/zones-bivouac?bbox=${key}`);
      if (!res.ok) return;
      const data = (await res.json()) as { features?: ZoneFeature[] };
      for (const f of data.features ?? []) {
        if (f.properties?.id) this.features.set(f.properties.id, f);
      }
      this.loadedTiles.add(key);
      this.syncSource();
    } catch {
      // Réseau indisponible : la tuile sera retentée au prochain déplacement.
    } finally {
      this.pending.delete(key);
    }
  }

  private openPopup(e: maplibregl.MapLayerMouseEvent): void {
    const map = this.map;
    const feature = e.features?.[0];
    if (!map || !feature) return;
    const p = feature.properties as ZoneFeature["properties"];
    const officielle = safeHttpUrl(p.urlOfficielle);
    const fiche = safeHttpUrl(p.urlFiche);
    const links = [
      officielle
        ? `<a href="${escapeHTML(officielle)}" target="_blank" rel="noopener" style="font-weight:600;color:var(--blaze)">${t("regulation.seeRule")}</a>`
        : null,
      fiche
        ? `<a href="${escapeHTML(fiche)}" target="_blank" rel="noopener" style="font-weight:600;color:var(--blaze)">${t("regulation.inpnSheet")}</a>`
        : null,
    ]
      .filter(Boolean)
      .join(" · ");
    this.popup?.remove();
    this.popup = new maplibregl.Popup({ offset: 8, maxWidth: "280px" })
      .setLngLat(e.lngLat)
      .setHTML(
        `<div style="font-family:var(--font-archivo),sans-serif">
           <strong style="font-size:13px">${escapeHTML(p.nomSite)}</strong>
           <div style="font-size:12px;margin-top:4px">${escapeHTML(p.regle)}</div>
           ${links ? `<div style="font-size:12px;margin-top:6px">${links}</div>` : ""}
         </div>`,
      )
      .addTo(map);
  }
}

function escapeHTML(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/**
 * N'accepte que http(s) : les URL de fiche INPN viennent d'un amont tiers
 * (WFS PatriNat) et finissent dans des href — un scheme `javascript:` ne doit
 * jamais y arriver, même si l'amont était compromis.
 */
export function safeHttpUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}
