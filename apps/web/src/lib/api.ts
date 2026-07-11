import { createClient } from "@epa/api-client";

/**
 * Client API côté serveur (React Server Components).
 * En production, EPA_API_URL pointera vers l'API du VPS.
 */
const API_URL = process.env.EPA_API_URL ?? "http://localhost:8781/v1";

export const api = createClient(API_URL);

/** Position par défaut du catalogue : Chamonix (zone pilote du jalon 1). */
export const DEFAULT_NEAR = "45.9237,6.8694";

export interface TrailFilters {
  q?: string;
  /** Niveaux d'effort à inclure (« 1,2 »). */
  effort?: string;
  /** Position « lat,lng » ; Chamonix par défaut. */
  near?: string;
}

export async function listTrails(filters: TrailFilters = {}) {
  const res = await api.GET("/trails", {
    params: {
      query: {
        near: filters.near ?? DEFAULT_NEAR,
        ...(filters.q ? { q: filters.q } : {}),
        ...(filters.effort ? { effort: filters.effort } : {}),
        limit: 50,
      },
    },
    // Le catalogue filtré est dynamique : pas de cache long.
    next: { revalidate: 60 },
  });
  return res.data?.trails ?? [];
}

export async function getTrail(slug: string) {
  const res = await api.GET("/trails/{slug}", {
    params: { path: { slug } },
    next: { revalidate: 300 },
  });
  return res.data ?? null;
}

export async function getBivouacSpots(slug: string) {
  const res = await api.GET("/trails/{slug}/bivouac-spots", {
    params: { path: { slug } },
    next: { revalidate: 300 },
  });
  return res.data?.spots ?? [];
}

export async function getTrailPois(slug: string) {
  const res = await api.GET("/trails/{slug}/pois", {
    params: { path: { slug } },
    next: { revalidate: 300 },
  });
  return res.data?.pois ?? [];
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h} h ${String(m).padStart(2, "0")}`;
}
