import type { MetadataRoute } from "next";

import { listSitemapTrails } from "@/lib/api";
import { SITE_URL } from "@/lib/site";

// Régénéré au plus une fois par heure (ISR).
export const revalidate = 3600;

// changeFrequency / priority omis : Google les ignore.
const STATIC_ROUTES = [
  "/",
  "/sentiers",
  "/donnees-osm",
  "/mentions-legales",
  "/confidentialite",
  "/cgu",
  "/cookies",
  "/suppression-compte",
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes = STATIC_ROUTES.map((path) => ({ url: `${SITE_URL}${path}` }));

  let trails: Awaited<ReturnType<typeof listSitemapTrails>>;
  try {
    trails = await listSitemapTrails();
  } catch (err) {
    // Au build, l'API peut être injoignable : on publie les pages statiques
    // pour ne pas bloquer le déploiement. En production, on relance l'erreur :
    // l'ISR garde alors le dernier sitemap complet au lieu d'en servir un vide.
    if (process.env.NEXT_PHASE !== "phase-production-build") throw err;
    console.error("sitemap : fiches indisponibles au build", err);
    trails = [];
  }

  return [
    ...staticRoutes,
    ...trails.map((trail) => ({
      url: `${SITE_URL}/sentiers/${trail.slug}`,
      lastModified: trail.updatedAt,
    })),
  ];
}
