/** Clé i18n du libellé d'un point d'eau selon sa nature BD TOPO. */
export function waterLabelKey(nature?: string): string {
  switch (nature) {
    case 'fountain':
      return 'trail.waterFountain';
    case 'capturedSpring':
      return 'trail.waterSpringCaptured';
    case 'spring':
      return 'trail.waterUntreated';
    default:
      return 'trail.waterPoint'; // ligne historique sans nature
  }
}

/** Équipement bâti (pastille pleine) vs eau brute/inconnue (contour). */
export const isBuiltWater = (nature?: string) =>
  nature === 'fountain' || nature === 'capturedSpring';
