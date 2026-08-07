import { create } from 'zustand';

/**
 * Fonds de carte disponibles. Plan IGN (tuiles vectorielles Géoplateforme,
 * licence ouverte) est le futur candidat au flag premium `ign_maps` — la
 * bascule passe déjà par ce module unique pour que le gating soit trivial.
 */
export type MapStyleId = 'openfreemap' | 'planIgn';

interface MapStyleEntry {
  id: MapStyleId;
  /** Clés i18n (résolues par `t()` à l'affichage) plutôt que libellés en dur. */
  labelKey: string;
  shortKey: string;
  url: string;
  /**
   * Variante sombre du fond (chargée automatiquement en thème sombre). Absente
   * pour les fonds sans style sombre publié (Plan IGN) : on les tamise alors
   * avec un calque sombre côté carte.
   */
  darkUrl?: string;
  attribution?: string;
}

export const MAP_STYLES: Record<MapStyleId, MapStyleEntry> = {
  openfreemap: {
    id: 'openfreemap',
    labelKey: 'map.styleFree',
    shortKey: 'map.styleFreeShort',
    url: 'https://tiles.openfreemap.org/styles/liberty',
    // OpenFreeMap publie un style sombre complet : en thème sombre, la carte
    // n'est plus un rectangle éclatant mais un fond encre cohérent avec l'app.
    darkUrl: 'https://tiles.openfreemap.org/styles/dark',
  },
  planIgn: {
    id: 'planIgn',
    labelKey: 'map.styleIgn',
    shortKey: 'map.styleIgnShort',
    url: 'https://data.geopf.fr/annexes/ressources/vectorTiles/styles/PLAN.IGN/standard.json',
    // Le style Géoplateforme ne déclare pas d'attribution : on l'affiche
    // nous-mêmes (obligation de la Licence Ouverte). Pas de style sombre
    // publié → tamisé par un calque sombre en thème sombre.
    attribution: '© IGN — Géoplateforme',
  },
};

export function otherMapStyle(id: MapStyleId): MapStyleId {
  return id === 'openfreemap' ? 'planIgn' : 'openfreemap';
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

/**
 * Fonte des labels de la couche pilules (`viewport-trails-pills`), une par
 * fond de carte — le glyphs server d'un style ne sait servir que SES fontes ;
 * en demander une absente casse silencieusement le rendu du texte (aucune
 * erreur). Contrairement au web (`pickTextFont` dans
 * `apps/web/src/lib/trails-bbox-layer.ts`, qui scanne le style chargé), on ne
 * peut pas introspecter le style natif ici : fontes vérifiées à la main
 * auprès des serveurs de glyphes de chaque fournisseur (liberty et sa
 * variante sombre servent toutes deux « Noto Sans Bold » ; Plan IGN sert
 * « Source Sans Pro Bold »).
 */
export function mapLabelFont(styleId: MapStyleId): string[] {
  return styleId === 'planIgn' ? ['Source Sans Pro Bold'] : ['Noto Sans Bold'];
}

interface MapStyleState {
  styleId: MapStyleId;
  /** Relief ombré (hillshade) affiché sous le tracé — activé par défaut. */
  reliefEnabled: boolean;
  /** Zones réglementées bivouac (polygones colorés) — visibles par défaut :
      c'est une information de légalité, pas un habillage optionnel. */
  zonesEnabled: boolean;
  toggle: () => void;
  toggleRelief: () => void;
  toggleZones: () => void;
}

/** Fond choisi, partagé par toutes les cartes de l'app (session en cours). */
export const useMapStyle = create<MapStyleState>((set) => ({
  styleId: 'openfreemap',
  reliefEnabled: true,
  zonesEnabled: true,
  toggle: () => set((s) => ({ styleId: otherMapStyle(s.styleId) })),
  toggleRelief: () => set((s) => ({ reliefEnabled: !s.reliefEnabled })),
  toggleZones: () => set((s) => ({ zonesEnabled: !s.zonesEnabled })),
}));
