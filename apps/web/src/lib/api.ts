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
  /**
   * Rayon en mètres autour de `near` — écrit uniquement par la carte
   * (sync carte→liste). Ignoré sans `near` explicite : borner la position
   * par défaut n'aurait pas de sens.
   */
  radius?: string;
}

/** Taille de page du catalogue (grilles 2 colonnes → rangées pleines). */
export const PAGE_SIZE = 24;

export async function listTrails(filters: TrailFilters = {}, page = 1) {
  // NaN (radius absent, illisible ou near manquant) = paramètre omis.
  const radius =
    filters.near && filters.radius
      ? Number.parseInt(filters.radius, 10)
      : Number.NaN;
  const res = await api.GET("/trails", {
    params: {
      query: {
        near: filters.near ?? DEFAULT_NEAR,
        ...(filters.q ? { q: filters.q } : {}),
        ...(filters.effort ? { effort: filters.effort } : {}),
        ...(Number.isFinite(radius) ? { radius } : {}),
        limit: PAGE_SIZE,
        ...(page > 1 ? { offset: (page - 1) * PAGE_SIZE } : {}),
      },
    },
    // Le catalogue filtré est dynamique : pas de cache long.
    next: { revalidate: 60 },
  });
  return {
    trails: res.data?.trails ?? [],
    // null = plus de page suivante.
    nextOffset: res.data?.nextOffset ?? null,
  };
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

export async function getTrailReglementation(slug: string) {
  const res = await api.GET("/trails/{slug}/reglementation", {
    params: { path: { slug } },
    next: { revalidate: 300 },
  });
  // null = réglementation indisponible (API muette) : l'encart ne s'affiche
  // pas, plutôt que d'affirmer à tort « aucune zone ».
  return res.data ?? null;
}
