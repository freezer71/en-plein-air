/**
 * URL publique du site — sert de base aux canoniques, à l'Open Graph et au
 * sitemap. Priorité : EPA_SITE_URL (domaine final, ex. https://enpleinair.fr),
 * sinon le domaine de production fourni par Vercel (sans protocole), sinon le
 * dev local.
 */
const vercelProdUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL;

export const SITE_URL = (
  process.env.EPA_SITE_URL ??
  (vercelProdUrl ? `https://${vercelProdUrl}` : "http://localhost:3000")
).replace(/\/$/, "");
