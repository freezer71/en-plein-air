import { createClient, type Place, type TrailSummary } from "@epa/api-client";

/**
 * Client API côté navigateur pour les suggestions de recherche
 * (même convention que catalogue-map : NEXT_PUBLIC_EPA_API_URL).
 */
const API_URL = process.env.NEXT_PUBLIC_EPA_API_URL ?? "http://localhost:8781/v1";

const api = createClient(API_URL);

export type { Place };
export type TrailSuggestion = TrailSummary;

/** Lieux correspondant à la saisie (géocodage IGN proxifié) ; [] si échec. */
export async function searchPlaces(q: string, limit = 5): Promise<Place[]> {
  try {
    const res = await api.GET("/geocode", { params: { query: { q, limit } } });
    return res.data?.places ?? [];
  } catch {
    return [];
  }
}

/** Sentiers correspondant à la saisie, par nom (sans centre) ; [] si échec. */
export async function searchTrailsByName(
  q: string,
  limit = 5,
): Promise<TrailSuggestion[]> {
  try {
    const res = await api.GET("/trails", { params: { query: { q, limit } } });
    return res.data?.trails ?? [];
  } catch {
    return [];
  }
}
