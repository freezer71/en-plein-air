import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Espaces privés (auth requise) ou d'administration : rien à indexer.
      disallow: ["/admin", "/favoris", "/trips", "/mes-traces"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
