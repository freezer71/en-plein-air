import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Espaces privés (auth requise), d'administration ou outils sans valeur
      // en recherche (planification d'un trip) : rien à explorer.
      disallow: [
        "/admin",
        "/compte",
        "/favoris",
        "/trips",
        "/mes-traces",
        "/verifier-email",
        "/sentiers/*/planifier",
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
