import maplibregl from "maplibre-gl";

import { resolvedThemeFromDom, useTheme } from "@/lib/theme";

/**
 * Fonds de carte des cartes web. Plan IGN = tuiles vectorielles de la
 * Géoplateforme (licence ouverte), futur candidat au flag premium
 * `ign_maps` — la bascule passe par ce module unique.
 */
export const MAP_STYLES: Record<
  MapStyleId,
  {
    label: string;
    short: string;
    url: string;
    /**
     * Variante sombre du fond (chargée automatiquement en thème sombre).
     * Absente pour les fonds sans style sombre publié (Plan IGN) : on les
     * tamise alors avec un calque sombre côté carte.
     */
    darkUrl?: string;
    attribution?: string;
  }
> = {
  openfreemap: {
    label: "Carte libre",
    short: "Libre",
    url: "https://tiles.openfreemap.org/styles/liberty",
    // OpenFreeMap publie un style sombre complet : en thème sombre, la carte
    // devient un fond encre cohérent avec l'app plutôt qu'un rectangle éclatant.
    darkUrl: "https://tiles.openfreemap.org/styles/dark",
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

/** URL du fond effective selon le thème (variante sombre si disponible). */
export function mapStyleUrl(id: MapStyleId, dark: boolean): string {
  const entry = MAP_STYLES[id];
  return dark && entry.darkUrl ? entry.darkUrl : entry.url;
}

/** Le fond a-t-il une variante sombre native ? Sinon : calque tamisant. */
export function hasDarkVariant(id: MapStyleId): boolean {
  return MAP_STYLES[id].darkUrl != null;
}

export function initialMapStyleUrl(): string {
  // Le DOM porte déjà le thème résolu (script anti-FOUC) avant le bootstrap du
  // store zustand : on lit donc le thème depuis le DOM, pas depuis le store.
  return mapStyleUrl(storedMapStyle(), resolvedThemeFromDom() === "dark");
}

/**
 * Couleur du tracé du sentier selon le thème (= --blaze de chaque palette).
 * Le tracé est peint sur le canvas WebGL de MapLibre → aucune var CSS possible,
 * un littéral est obligatoire.
 */
export function trailLineColor(): string {
  return resolvedThemeFromDom() === "dark" ? "#e4593f" : "#c0331b";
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
  private dark = resolvedThemeFromDom() === "dark";
  private unsubTheme?: () => void;
  private onStyleLoad?: () => void;

  onAdd(map: maplibregl.Map): HTMLElement {
    this.map = map;
    this.syncAttribution();

    // Invariant : addControl() est appelé AVANT les `map.on("style.load")` des
    // composants → notre handler s'exécute en premier et le calque tamisant
    // reste SOUS les tracés dessinés ensuite.
    this.onStyleLoad = () => this.syncDarkTint();
    map.on("style.load", this.onStyleLoad);

    // Le thème peut changer pendant que la carte est affichée : on recharge
    // alors le style adéquat. La garde `dark === this.dark` neutralise le faux
    // réveil au bootstrap du store (quand `resolved` ne change pas vraiment).
    this.unsubTheme = useTheme.subscribe((state) => {
      const dark = state.resolved === "dark";
      if (dark === this.dark || !this.map) return;
      this.dark = dark;
      this.map.setStyle(mapStyleUrl(this.current, dark));
    });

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
      map.setStyle(mapStyleUrl(this.current, this.dark));
      this.syncAttribution();
      sync();
    });
    sync();

    container.appendChild(button);
    this.container = container;
    return container;
  }

  onRemove(): void {
    this.unsubTheme?.();
    this.unsubTheme = undefined;
    if (this.map && this.onStyleLoad) this.map.off("style.load", this.onStyleLoad);
    this.onStyleLoad = undefined;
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

  /**
   * Tamise les fonds sans variante sombre native (Plan IGN) par un calque
   * sombre — portage du tamis mobile, mêmes valeurs. Rien à supprimer : chaque
   * setStyle repart d'un style vierge, le calque est réajouté au besoin.
   */
  private syncDarkTint(): void {
    if (
      this.map &&
      this.dark &&
      !hasDarkVariant(this.current) &&
      !this.map.getLayer("epa-dark-tint")
    ) {
      this.map.addLayer({
        id: "epa-dark-tint",
        type: "background",
        paint: { "background-color": "rgba(10, 16, 12, 0.35)" },
      });
    }
  }
}
