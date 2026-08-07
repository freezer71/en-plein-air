/**
 * Tranches des filtres numériques du catalogue (distance, durée, dénivelé).
 * Sélection unique par dimension (pas de multi-sélection). Bornes partagées
 * mobile/web : le store de filtres et l'URL web (params API `lmin`/`lmax`,
 * `dmin`/`dmax`, `amin`/`amax`) consomment directement `min`/`max` ; les
 * libellés vivent dans `@epa/i18n` (`trails.lengthRanges` etc.), index-alignés
 * sur ces tableaux (même motif que `trails.effortLabels`).
 */

/** Une tranche : bornes en unité native du champ, un côté ouvert aux extrêmes. */
export interface FilterRange {
  key: string;
  min?: number;
  max?: number;
}

/** Longueur du sentier, en mètres : <5 km / 5-10 km / 10-20 km / >20 km. */
export const LENGTH_RANGES: readonly FilterRange[] = [
  { key: "lt-5000", max: 5000 },
  { key: "5000-10000", min: 5000, max: 10000 },
  { key: "10000-20000", min: 10000, max: 20000 },
  { key: "gt-20000", min: 20000 },
];

/** Durée estimée, en minutes : <2 h / 2-4 h / 4-8 h / >8 h. */
export const DURATION_RANGES: readonly FilterRange[] = [
  { key: "lt-120", max: 120 },
  { key: "120-240", min: 120, max: 240 },
  { key: "240-480", min: 240, max: 480 },
  { key: "gt-480", min: 480 },
];

/** Dénivelé positif, en mètres : <300 m / 300-800 m / 800-1500 m / >1500 m. */
export const ASCENT_RANGES: readonly FilterRange[] = [
  { key: "lt-300", max: 300 },
  { key: "300-800", min: 300, max: 800 },
  { key: "800-1500", min: 800, max: 1500 },
  { key: "gt-1500", min: 1500 },
];
