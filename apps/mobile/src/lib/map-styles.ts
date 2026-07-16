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
  attribution?: string;
}

export const MAP_STYLES: Record<MapStyleId, MapStyleEntry> = {
  openfreemap: {
    id: 'openfreemap',
    labelKey: 'map.styleFree',
    shortKey: 'map.styleFreeShort',
    url: 'https://tiles.openfreemap.org/styles/liberty',
  },
  planIgn: {
    id: 'planIgn',
    labelKey: 'map.styleIgn',
    shortKey: 'map.styleIgnShort',
    url: 'https://data.geopf.fr/annexes/ressources/vectorTiles/styles/PLAN.IGN/standard.json',
    // Le style Géoplateforme ne déclare pas d'attribution : on l'affiche
    // nous-mêmes (obligation de la Licence Ouverte).
    attribution: '© IGN — Géoplateforme',
  },
};

export function otherMapStyle(id: MapStyleId): MapStyleId {
  return id === 'openfreemap' ? 'planIgn' : 'openfreemap';
}

interface MapStyleState {
  styleId: MapStyleId;
  toggle: () => void;
}

/** Fond choisi, partagé par toutes les cartes de l'app (session en cours). */
export const useMapStyle = create<MapStyleState>((set) => ({
  styleId: 'openfreemap',
  toggle: () => set((s) => ({ styleId: otherMapStyle(s.styleId) })),
}));
