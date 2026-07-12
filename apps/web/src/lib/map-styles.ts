import maplibregl from "maplibre-gl";

/**
 * Fonds de carte des cartes web. Plan IGN = tuiles vectorielles de la
 * Géoplateforme (licence ouverte), futur candidat au flag premium
 * `ign_maps` — la bascule passe par ce module unique.
 */
export const MAP_STYLES: Record<
  MapStyleId,
  { label: string; short: string; url: string; attribution?: string }
> = {
  openfreemap: {
    label: "Carte libre",
    short: "Libre",
    url: "https://tiles.openfreemap.org/styles/liberty",
  },
  planIgn: {
    label: "Plan IGN",
    short: "IGN",
    url: "https://data.geopf.fr/annexes/ressources/vectorTiles/styles/PLAN.IGN/standard.json",
    // Le TileJSON de la Géoplateforme ne déclare pas d'attribution :
    // on la porte nous-mêmes (obligation de la Licence Ouverte).
    attribution: "© IGN — Géoplateforme",
  },
};

export type MapStyleId = "openfreemap" | "planIgn";

const STORAGE_KEY = "epa.mapStyle";

export function storedMapStyle(): MapStyleId {
  if (typeof window === "undefined") return "openfreemap";
  return window.localStorage.getItem(STORAGE_KEY) === "planIgn"
    ? "planIgn"
    : "openfreemap";
}

export function initialMapStyleUrl(): string {
  return MAP_STYLES[storedMapStyle()].url;
}

function otherStyle(id: MapStyleId): MapStyleId {
  return id === "openfreemap" ? "planIgn" : "openfreemap";
}

/**
 * Contrôle MapLibre de bascule du fond (libre ↔ Plan IGN), persistée en
 * localStorage. Le bouton affiche le fond vers lequel on bascule. Porte
 * aussi le contrôle d'attribution (créer la carte avec
 * `attributionControl: false`) pour injecter l'attribution IGN.
 *
 * Les sources/couches ajoutées par-dessus le style sont perdues à la
 * bascule : les composants doivent dessiner leurs surcouches sur
 * l'événement "style.load" (qui refire à chaque setStyle), pas sur "load".
 */
export class MapStyleToggle implements maplibregl.IControl {
  private current: MapStyleId = storedMapStyle();
  private container?: HTMLDivElement;
  private map?: maplibregl.Map;
  private attribution?: maplibregl.AttributionControl;

  onAdd(map: maplibregl.Map): HTMLElement {
    this.map = map;
    this.syncAttribution();

    const container = document.createElement("div");
    container.className = "maplibregl-ctrl maplibregl-ctrl-group";
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("data-testid", "map-style-toggle");
    button.style.width = "auto";
    button.style.padding = "0 10px";
    button.style.font = "700 11px var(--font-archivo), sans-serif";

    const sync = () => {
      const target = MAP_STYLES[otherStyle(this.current)];
      button.textContent = target.short;
      button.title = `Fond de carte : passer à ${target.label}`;
    };
    button.addEventListener("click", () => {
      this.current = otherStyle(this.current);
      try {
        window.localStorage.setItem(STORAGE_KEY, this.current);
      } catch {
        // Stockage indisponible (navigation privée) : bascule non persistée.
      }
      map.setStyle(MAP_STYLES[this.current].url);
      this.syncAttribution();
      sync();
    });
    sync();

    container.appendChild(button);
    this.container = container;
    return container;
  }

  onRemove(): void {
    // Deux chemins d'arrivée : removeControl(toggle) sur carte vivante (il
    // faut bien retirer l'attribution) et map.remove(), qui appelle le
    // onRemove de CHAQUE contrôle sans purger sa liste — l'attribution est
    // alors déjà détachée (hasControl répond pourtant vrai) et la retirer
    // une seconde fois jette dans MapLibre.
    if (this.map && this.attribution && this.map.hasControl(this.attribution)) {
      try {
        this.map.removeControl(this.attribution);
      } catch {
        // Attribution déjà détachée par map.remove() : rien à retirer.
      }
    }
    this.attribution = undefined;
    this.map = undefined;
    this.container?.remove();
    this.container = undefined;
  }

  /** Recrée le contrôle d'attribution avec celle du fond actif. */
  private syncAttribution(): void {
    if (!this.map) return;
    if (this.attribution && this.map.hasControl(this.attribution)) {
      this.map.removeControl(this.attribution);
    }
    const custom = MAP_STYLES[this.current].attribution;
    this.attribution = new maplibregl.AttributionControl({
      compact: true,
      ...(custom ? { customAttribution: custom } : {}),
    });
    this.map.addControl(this.attribution);
  }
}
