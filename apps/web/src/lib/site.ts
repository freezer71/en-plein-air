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

/** Fiche App Store de l'app iOS (badges de la landing, données structurées). */
export const APP_STORE_URL = "https://apps.apple.com/fr/app/en-plein-air/id6790591737";
