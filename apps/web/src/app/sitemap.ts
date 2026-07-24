import type { MetadataRoute } from "next";

import { listTrails } from "@/lib/api";
import { SITE_URL } from "@/lib/site";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/sentiers`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/donnees-osm`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/mentions-legales`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/confidentialite`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/cgu`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/cookies`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/suppression-compte`, changeFrequency: "yearly", priority: 0.3 },
  ];

  // API indisponible → sitemap sans les fiches plutôt qu'une erreur 500.
  let trailRoutes: MetadataRoute.Sitemap = [];
  try {
    const { trails } = await listTrails();
    trailRoutes = trails.map((trail) => ({
      url: `${SITE_URL}/sentiers/${trail.slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.8,
    }));
  } catch {
    trailRoutes = [];
  }

  return [...staticRoutes, ...trailRoutes];
}
