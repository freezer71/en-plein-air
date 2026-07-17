/**
 * URL publique du site — sert de base aux canoniques, à l'Open Graph et au
 * sitemap. En production, poser EPA_SITE_URL (ex. https://enpleinair.fr).
 */
export const SITE_URL = (
  process.env.EPA_SITE_URL ?? "http://localhost:3000"
).replace(/\/$/, "");
