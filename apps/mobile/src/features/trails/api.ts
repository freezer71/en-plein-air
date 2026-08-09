import { coarseLatLng, type LatLng } from '@epa/core';
import { useEffect, useMemo, useRef, useState } from 'react';

import { api } from '@/features/auth/session';
import {
  useBlockedAuthorIds,
  withoutBlockedAuthors,
} from '@/features/moderation/blocked-authors';
import { useLoadable } from '@/lib/use-loadable';

/** Position par défaut tant que la géoloc n'est pas branchée : Chamonix. */
export const DEFAULT_NEAR = { lat: 45.9237, lng: 6.8694 };

export type TrailSummary = NonNullable<
  Awaited<ReturnType<typeof fetchTrails>>['data']
>['trails'][number];

export type TrailDetail = NonNullable<
  Awaited<ReturnType<typeof fetchTrail>>['data']
>;

export type Forecast = NonNullable<
  Awaited<ReturnType<typeof fetchWeather>>['data']
>;

export type { BivouacSpot, Checkpoint, CheckpointKind } from '@epa/api-client';

export type TrailPoi = NonNullable<
  Awaited<ReturnType<typeof fetchPois>>['data']
>['pois'][number];

function fetchPois(slug: string) {
  return api.GET('/trails/{slug}/pois', { params: { path: { slug } } });
}

export interface TrailQuery {
  near?: { lat: number; lng: number };
  /** Rayon de recherche en mètres autour de `near` (clampé serveur à 100 km). */
  radiusM?: number;
  q?: string;
  /** Niveaux d'effort à inclure (vide = tous). */
  efforts?: number[];
  /** true = recherche par nom seul, sans centre (suggestions). */
  noNear?: boolean;
  /** Tranches numériques (params API verbatim, unité native du champ). */
  lengthMin?: number;
  lengthMax?: number;
  durationMin?: number;
  durationMax?: number;
  ascentMin?: number;
  ascentMax?: number;
  /** true = boucles uniquement ; absent = pas de filtre. */
  loop?: boolean;
}

/** Champs de tranches numériques communs à `/trails` (near/bbox) et bbox. */
function rangeQueryParams(query: TrailQuery) {
  return {
    ...(query.lengthMin != null ? { lmin: Math.round(query.lengthMin) } : {}),
    ...(query.lengthMax != null ? { lmax: Math.round(query.lengthMax) } : {}),
    ...(query.durationMin != null ? { dmin: Math.round(query.durationMin) } : {}),
    ...(query.durationMax != null ? { dmax: Math.round(query.durationMax) } : {}),
    ...(query.ascentMin != null ? { amin: Math.round(query.ascentMin) } : {}),
    ...(query.ascentMax != null ? { amax: Math.round(query.ascentMax) } : {}),
    ...(query.loop ? { loop: true } : {}),
  };
}

export function fetchTrails(query: TrailQuery, limit: number, offset = 0) {
  // Arrondi au centième de degré (~1,1 km) : la position exacte ne quitte pas
  // l'appareil. Seul endroit du code qui écrit `near` — l'arrondir ici couvre
  // tous les chemins (bouton « autour de moi », recentrage, pan), sans toucher
  // à l'état `near` qui pilote aussi la caméra de la carte.
  const near = coarseLatLng(query.near ?? DEFAULT_NEAR);
  return api.GET('/trails', {
    params: {
      query: {
        ...(query.noNear ? {} : { near: `${near.lat},${near.lng}` }),
        ...(query.radiusM != null && !query.noNear
          ? { radius: Math.round(query.radiusM) }
          : {}),
        ...(query.q ? { q: query.q } : {}),
        ...(query.efforts?.length ? { effort: query.efforts.join(',') } : {}),
        ...rangeQueryParams(query),
        limit,
        ...(offset > 0 ? { offset } : {}),
      },
    },
  });
}

/**
 * Sous-ensemble de `TrailQuery` transmis à la couche d'emprise : la carte
 * montre le même sous-ensemble que la liste (amendement de la revue du
 * chantier bbox — `q` et `effort` sont supportés par l'API en mode bbox).
 */
export type BBoxFilters = Pick<
  TrailQuery,
  | 'q'
  | 'efforts'
  | 'lengthMin'
  | 'lengthMax'
  | 'durationMin'
  | 'durationMax'
  | 'ascentMin'
  | 'ascentMax'
  | 'loop'
>;

/** Emprise WGS84 « ouest,sud,est,nord » clampée, format attendu par l'API. */
function fetchTrailsBBox(
  bounds: { west: number; south: number; east: number; north: number },
  filters: BBoxFilters = {},
) {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  // Snap vers l'extérieur au centième de degré, même seuil que `near` : au
  // zoom maximum, une emprise au dix-millième (~11 m) révélerait la position
  // aussi finement qu'un relevé GPS brut. L'emprise transmise grandit de
  // 1,1 km au plus par côté — sans effet, la réponse étant de toute façon
  // plafonnée côté serveur — et les clés de cache deviennent stables sur les
  // micro-pans.
  const bbox = [
    Math.floor(clamp(bounds.west, -180, 180) * 100) / 100,
    Math.floor(clamp(bounds.south, -90, 90) * 100) / 100,
    Math.ceil(clamp(bounds.east, -180, 180) * 100) / 100,
    Math.ceil(clamp(bounds.north, -90, 90) * 100) / 100,
  ].join(',');
  return api.GET('/trails', {
    params: {
      query: {
        bbox,
        ...(filters.q ? { q: filters.q } : {}),
        ...(filters.efforts?.length ? { effort: filters.efforts.join(',') } : {}),
        ...rangeQueryParams(filters),
      },
    },
  });
}

/** Clé stable des filtres transmis à la couche d'emprise, pour les deps d'effet. */
function bboxFiltersKey(filters: BBoxFilters): string {
  return [
    filters.q ?? '',
    filters.efforts?.join(',') ?? '',
    filters.lengthMin ?? '',
    filters.lengthMax ?? '',
    filters.durationMin ?? '',
    filters.durationMax ?? '',
    filters.ascentMin ?? '',
    filters.ascentMax ?? '',
    filters.loop ? '1' : '',
  ].join('|');
}

/**
 * Sentiers de l'emprise courante pour la couche carte (jusqu'à 250, triés
 * par longueur décroissante côté serveur). Débouncé : l'emprise change à
 * chaque fin de déplacement. Confort en ligne uniquement — pas de cache
 * hors-ligne, un échec réseau laisse la couche telle quelle.
 */
export function useViewportTrails(
  bounds: { west: number; south: number; east: number; north: number },
  filters: BBoxFilters = {},
): TrailSummary[] {
  const [trails, setTrails] = useState<TrailSummary[]>([]);
  const generation = useRef(0);
  const filtersKey = bboxFiltersKey(filters);
  useEffect(() => {
    const id = ++generation.current;
    const timer = setTimeout(() => {
      void fetchTrailsBBox(bounds, filters)
        .then((res) => {
          // Réponse obsolète (l'emprise a déjà changé) : ignorée.
          if (id !== generation.current || !res.data) return;
          setTrails(res.data.trails);
        })
        // Réseau indisponible : la couche garde son dernier état, l'emprise
        // suivante réessaiera.
        .catch(() => {});
    }, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bounds, filtersKey]);
  return trails;
}

function fetchTrail(slug: string) {
  return api.GET('/trails/{slug}', { params: { path: { slug } } });
}

function fetchWeather(lat: number, lng: number, elevation?: number) {
  return api.GET('/weather', {
    params: {
      query: { lat, lng, ...(elevation != null ? { elevation } : {}) },
    },
  });
}

export function useSavedTrails(enabled: boolean) {
  const loadable = useLoadable(
    async () => {
      if (!enabled) return [];
      const res = await api.GET('/me/saved-trails');
      return res.data?.trails ?? null;
    },
    [enabled],
    enabled ? 'saved-trails' : undefined,
  );
  // Les favoris servis du cache disque datent d'avant un éventuel masquage
  // d'auteur : on rejoue le filtre côté client (le serveur, lui, filtre déjà).
  const blockedIds = useBlockedAuthorIds();
  const data = useMemo(
    () => (loadable.data ? withoutBlockedAuthors(loadable.data, blockedIds) : loadable.data),
    [loadable.data, blockedIds],
  );
  return { ...loadable, data };
}

export function useTrail(slug: string) {
  return useLoadable(
    async () => (await fetchTrail(slug)).data ?? null,
    [slug],
    `trail:${slug}`,
  );
}

export function useWeather(lat?: number, lng?: number, elevation?: number) {
  return useLoadable(
    async () => {
      if (lat == null || lng == null) return null;
      return (await fetchWeather(lat, lng, elevation)).data ?? null;
    },
    [lat, lng, elevation],
    lat != null && lng != null
      ? `weather:${lat.toFixed(2)},${lng.toFixed(2)},${elevation ?? ''}`
      : undefined,
  );
}

export function useBivouacSpots(slug: string) {
  return useLoadable(
    async () => {
      const res = await api.GET('/trails/{slug}/bivouac-spots', {
        params: { path: { slug } },
      });
      return res.data?.spots ?? null;
    },
    [slug],
    `spots:${slug}`,
  );
}

export function useTrailPois(slug: string) {
  return useLoadable(
    async () => (await fetchPois(slug)).data?.pois ?? null,
    [slug],
    `pois:${slug}`,
  );
}

export type TrailReglementation = NonNullable<
  Awaited<ReturnType<typeof fetchReglementation>>['data']
>;

function fetchReglementation(slug: string) {
  return api.GET('/trails/{slug}/reglementation', { params: { path: { slug } } });
}

/** Verdict bivouac du sentier (zones réglementées croisées par le tracé). */
export function useTrailRegulation(slug: string) {
  return useLoadable(
    async () => (await fetchReglementation(slug)).data ?? null,
    [slug],
    `regul:${slug}`,
  );
}

export function useCheckpoints(slug: string, enabled: boolean) {
  return useLoadable(
    async () => {
      if (!enabled) return [];
      const res = await api.GET('/trails/{slug}/checkpoints', {
        params: { path: { slug } },
      });
      return res.data?.checkpoints ?? null;
    },
    [slug, enabled],
    enabled ? `checkpoints:${slug}` : undefined,
  );
}

export async function addCheckpoint(
  slug: string,
  kind: import('@epa/api-client').CheckpointKind,
  name: string,
  lat: number,
  lng: number,
) {
  const res = await api.POST('/trails/{slug}/checkpoints', {
    params: { path: { slug } },
    body: { kind, name, lat, lng },
  });
  return res.data ?? null;
}

export async function removeCheckpoint(checkpointId: string): Promise<boolean> {
  const res = await api.DELETE('/me/checkpoints/{checkpointId}', {
    params: { path: { checkpointId } },
  });
  return !res.error;
}

export async function setTrailSaved(trailId: string, saved: boolean): Promise<boolean> {
  const params = { params: { path: { trailId } } };
  const res = saved
    ? await api.PUT('/me/saved-trails/{trailId}', params)
    : await api.DELETE('/me/saved-trails/{trailId}', params);
  return !res.error;
}

export function useSavedTrailIds(enabled: boolean) {
  // Tableau (et non Set) : la valeur passe par JSON.stringify dans le cache
  // disque, où un Set se sérialiserait en `{}` — l'état « enregistré » doit
  // rester consultable hors-ligne.
  return useLoadable<string[]>(
    async () => {
      if (!enabled) return [];
      const res = await api.GET('/me/saved-trails');
      if (!res.data) return null;
      return res.data.trails.map((t) => t.id);
    },
    [enabled],
    enabled ? 'saved-trail-ids' : undefined,
  );
}

// Remontée dans @epa/core (le web en a besoin aussi) ; ré-exportée ici parce
// que les écrans mobiles l'importent depuis ce module de domaine.
export { toPolyline } from '@epa/core';

/** Emprise [[ouest, sud], [est, nord]] d'une polyligne. */
export function polylineBounds(line: LatLng[]): [[number, number], [number, number]] {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const p of line) {
    west = Math.min(west, p.lng);
    east = Math.max(east, p.lng);
    south = Math.min(south, p.lat);
    north = Math.max(north, p.lat);
  }
  return [
    [west, south],
    [east, north],
  ];
}
