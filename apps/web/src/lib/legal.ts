/**
 * Identité légale et informations d’hébergement, centralisées pour les pages
 * légales du site (confidentialité, mentions légales, CGU, cookies, suppression
 * de compte). Le mobile pointe vers ces mêmes pages web.
 *
 * ⚠️ À COMPLÉTER par l’éditeur : les champs marqués « À COMPLÉTER » sont
 * OBLIGATOIRES pour des mentions légales valides d’un auto-entrepreneur
 * (loi pour la confiance dans l’économie numérique, art. 6-III). Tant qu’ils
 * ne sont pas renseignés, ne pas considérer les pages comme publiables en l’état.
 */
export const LEGAL = {
  /** Date affichée en tête de chaque page (« Dernière mise à jour »). */
  lastUpdated: "24 juillet 2026",

  siteName: "En Plein Air",
  siteUrl: "https://enpleinair.koumalabs.org",

  /** Email de contact / exercice des droits RGPD. À confirmer. */
  contactEmail: "contact@enpleinair.koumalabs.org",

  /** Éditeur du site — auto-entrepreneur (entrepreneur individuel). */
  editor: {
    name: "À COMPLÉTER — Prénom NOM de l’auto-entrepreneur",
    status: "Entrepreneur individuel (micro-entreprise)",
    siret: "À COMPLÉTER — SIRET à 14 chiffres",
    address: "À COMPLÉTER — adresse professionnelle déclarée",
    /** Directeur de la publication (souvent l’éditeur lui-même). */
    publicationDirector: "À COMPLÉTER — Prénom NOM",
  },

  /** Hébergeurs (art. 6-III LCEN). Web confirmé Vercel ; API + base Railway UE. */
  hosting: {
    web: {
      name: "Vercel Inc.",
      address: "340 S Lemon Ave #4133, Walnut, CA 91789, États-Unis",
      note: "Front web (rendu et diffusion via un réseau de distribution mondial).",
    },
    backend: {
      name: "Railway Corp.",
      address: "80 Vallejo St, San Francisco, CA 94111, États-Unis",
      region: "Union européenne — Amsterdam (europe-west4)",
      note: "API et base de données PostgreSQL/PostGIS, hébergées en région UE.",
    },
  },
} as const;
