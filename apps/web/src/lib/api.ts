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
  /** Bornes de longueur en mètres (tranches UI, params API verbatim). */
  lmin?: string;
  lmax?: string;
  /** Bornes de durée estimée en minutes. */
  dmin?: string;
  dmax?: string;
  /** Bornes de dénivelé positif en mètres. */
  amin?: string;
  amax?: string;
  /** « true » = boucles uniquement ; toute autre valeur est ignorée. */
  loop?: string;
}

/** Entier lisible ou undefined : un param de tranche illisible est omis. */
function parseIntParam(value: string | undefined): number | undefined {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** Taille de page du catalogue (grilles 2 colonnes → rangées pleines). */
export const PAGE_SIZE = 24;

export async function listTrails(filters: TrailFilters = {}, page = 1) {
  // NaN (radius absent, illisible ou near manquant) = paramètre omis.
  const radius =
    filters.near && filters.radius
      ? Number.parseInt(filters.radius, 10)
      : Number.NaN;
  // Tranches numériques : param illisible = omis (l'API validerait en 400).
  const lmin = parseIntParam(filters.lmin);
  const lmax = parseIntParam(filters.lmax);
  const dmin = parseIntParam(filters.dmin);
  const dmax = parseIntParam(filters.dmax);
  const amin = parseIntParam(filters.amin);
  const amax = parseIntParam(filters.amax);
  const res = await api.GET("/trails", {
    params: {
      query: {
        near: filters.near ?? DEFAULT_NEAR,
        ...(filters.q ? { q: filters.q } : {}),
        ...(filters.effort ? { effort: filters.effort } : {}),
        ...(Number.isFinite(radius) ? { radius } : {}),
        ...(lmin !== undefined ? { lmin } : {}),
        ...(lmax !== undefined ? { lmax } : {}),
        ...(dmin !== undefined ? { dmin } : {}),
        ...(dmax !== undefined ? { dmax } : {}),
        ...(amin !== undefined ? { amin } : {}),
        ...(amax !== undefined ? { amax } : {}),
        ...(filters.loop === "true" ? { loop: true } : {}),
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

/**
 * Fiche publique d'un sentier ; null seulement si l'API répond 404 (inexistant
 * ou privé). Toute autre erreur est levée : la page en ISR garde alors sa
 * version en cache au lieu d'enregistrer une fausse 404.
 */
export async function getTrail(slug: string) {
  const res = await api.GET("/trails/{slug}", {
    params: { path: { slug } },
    next: { revalidate: 300 },
  });
  if (res.data) return res.data;
  if (res.response.status === 404) return null;
  throw new Error(`API /trails/${slug} : HTTP ${res.response.status}`);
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

/**
 * Toutes les fiches indexables (slug + date d'import), pour le sitemap.
 * L'endpoint pagine par 5000 : on suit nextOffset jusqu'au bout.
 */
export async function listSitemapTrails() {
  const entries: { slug: string; updatedAt: string }[] = [];
  let offset = 0;
  for (;;) {
    const { data, response } = await api.GET("/sitemap/trails", {
      params: { query: { offset } },
      next: { revalidate: 3600 },
    });
    if (!data) throw new Error(`API /sitemap/trails : HTTP ${response.status}`);
    entries.push(...data.trails);
    // Dernière page pleine → nextOffset vers une page vide : on s'y arrête.
    if (data.trails.length === 0 || data.nextOffset == null) break;
    offset = data.nextOffset;
  }
  return entries;
}
