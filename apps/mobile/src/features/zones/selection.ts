import { create } from 'zustand';

import type { ZoneFeatureProperties } from '@/features/zones/api';

interface ZoneSelectionState {
  /** Zones sous le dernier appui, du plus restrictif au moins restrictif.
      Liste vide = aucune sélection, la feuille est fermée. */
  zones: ZoneFeatureProperties[];
  open: (zones: ZoneFeatureProperties[]) => void;
  close: () => void;
}

/**
 * Zone(s) sélectionnée(s) par un appui sur la carte, partagées par toutes les
 * cartes de l'app (session en cours).
 *
 * Store plutôt que callback : `ZonesLayer` est monté tout au fond de
 * `TrailMap` comme d'`ExploreMap`, un `onZonePress` devrait donc traverser
 * `TrailMapProps` ET `ExploreMapProps` juste pour redescendre jusqu'à lui.
 * Même motif que `zonesEnabled` dans `useMapStyle` : l'état transverse de la
 * couche zones vit à côté de la couche, pas dans les props des cartes.
 */
export const useZoneSelection = create<ZoneSelectionState>((set) => ({
  zones: [],
  open: (zones) => set({ zones }),
  close: () => set({ zones: [] }),
}));
