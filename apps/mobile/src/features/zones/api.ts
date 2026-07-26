import { api } from '@/features/auth/session';
import { useLoadable, type Loadable } from '@/lib/use-loadable';

/**
 * Couche « zones réglementées bivouac » : GET /zones-bivouac?bbox=… servi par
 * l'API depuis les périmètres INPN. Le bbox demandé est snappé vers
 * l'extérieur sur une grille de 0,5° : les clés de cache disque restent
 * stables pendant les micro-déplacements de carte, et la couche déjà
 * consultée reste disponible hors-ligne (flag `stale`).
 */

/** Emprise courante de la carte, en degrés WGS84. */
export interface ZoneBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** Pas de la grille de snap, en degrés. */
const GRID_DEG = 0.5;
/** Même plafond que l'API (aire max d'un bbox, en deg²) : au-delà, on ne
 * demande rien plutôt que d'essuyer un 400 — l'utilisateur est trop dézoomé. */
const MAX_FETCH_DEG2 = 4;

/**
 * Snap d'une emprise vers l'extérieur sur la grille, sous forme de clé
 * « minLng,minLat,maxLng,maxLat » prête pour l'API — null si l'emprise
 * snappée dépasse le plafond de l'API.
 */
export function snapBBoxKey(b: ZoneBounds): string | null {
  const west = Math.floor(b.west / GRID_DEG) * GRID_DEG;
  const south = Math.floor(b.south / GRID_DEG) * GRID_DEG;
  const east = Math.ceil(b.east / GRID_DEG) * GRID_DEG;
  const north = Math.ceil(b.north / GRID_DEG) * GRID_DEG;
  if ((east - west) * (north - south) > MAX_FETCH_DEG2) return null;
  return `${west},${south},${east},${north}`;
}

export interface ZoneFeatureProperties {
  id: string;
  /** Famille d'espace protégé — servie par l'API dans les properties de chaque
      Feature (schéma ZoneBivouac), pour libeller la zone sans second appel. */
  type: string;
  statut: 'interdit' | 'reglemente' | 'info';
  nomSite: string;
  regle: string;
  urlOfficielle?: string;
  urlFiche?: string;
}

/** Libellé i18n par famille d'espace protégé. Partagé par l'encart
    « Réglementation bivouac » de la fiche et la feuille de zone de la carte :
    les deux affichent le même vocabulaire pour la même donnée amont. */
export const ZONE_TYPE_LABEL_KEYS: Record<string, string> = {
  pn_coeur: 'regulation.typePnCoeur',
  pn_adhesion: 'regulation.typePnAdhesion',
  rnn: 'regulation.typeRnn',
  rnr: 'regulation.typeRnr',
  rnc: 'regulation.typeRnc',
  rb: 'regulation.typeRb',
  rncfs: 'regulation.typeRncfs',
  apb: 'regulation.typeApb',
};

/** FeatureCollection servie par l'API (openapi.yaml la décrit en objet libre). */
export interface ZonesFeatureCollection {
  type: 'FeatureCollection';
  features: {
    type: 'Feature';
    geometry: { type: 'MultiPolygon'; coordinates: number[][][][] };
    properties: ZoneFeatureProperties;
  }[];
}

const EMPTY_COLLECTION: ZonesFeatureCollection = {
  type: 'FeatureCollection',
  features: [],
};

/**
 * Zones réglementées croisant l'emprise. `enabled` coupe tout appel réseau
 * quand la couche est masquée (même doctrine que le relief : une couche
 * invisible ne coûte rien).
 */
export function useZonesBivouac(
  bounds: ZoneBounds | null,
  enabled: boolean,
): Loadable<ZonesFeatureCollection> {
  const bbox = enabled && bounds ? snapBBoxKey(bounds) : null;
  return useLoadable<ZonesFeatureCollection>(
    async () => {
      if (!bbox) return EMPTY_COLLECTION;
      const res = await api.GET('/zones-bivouac', {
        params: { query: { bbox } },
      });
      // Le contrat décrit la FeatureCollection en objet libre (comme la
      // géométrie des sentiers) : le type précis est porté ici.
      return (res.data as ZonesFeatureCollection | undefined) ?? null;
    },
    [bbox],
    bbox ? `zones:${bbox}` : undefined,
  );
}
