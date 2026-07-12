import type { Place } from '@epa/api-client';
import { api } from '@/features/auth/session';

export type { Place };

/** Résout un lieu (commune, lieu-dit, POI) via /geocode ; null si échec. */
export async function fetchGeocode(q: string, limit = 5): Promise<Place[] | null> {
  const res = await api.GET('/geocode', { params: { query: { q, limit } } });
  return res.data?.places ?? null;
}
