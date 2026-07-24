/**
 * Identité légale et informations d’hébergement, centralisées pour les pages
 * légales du site (confidentialité, mentions légales, CGU, cookies, suppression
 * de compte). Le mobile pointe vers ces mêmes pages web.
 *
 * Éditeur : entrepreneur individuel (identité issue du registre public
 * annuaire-entreprises.data.gouv.fr, SIRET 984 733 204 00015).
 */
export const LEGAL = {
  /** Date affichée en tête de chaque page (« Dernière mise à jour »). */
  // À garder synchronisé avec auth.TermsVersion côté API (services/api) : c'est
  // la version référencée par les preuves de consentement en base.
  lastUpdated: "25 juillet 2026",

  siteName: "En Plein Air",
  siteUrl: "https://enpleinair.koumalabs.org",

  /** Email de contact / exercice des droits RGPD. */
  contactEmail: "hello@koumalabs.org",

  /** Éditeur du site — entrepreneur individuel. */
  editor: {
    name: "Tharshan Vishnukumar",
    status: "Entrepreneur individuel",
    siret: "984 733 204 00015",
    address: "5 rue Jean-Baptiste Lully, 77340 Pontault-Combault",
    /** Directeur de la publication (l’éditeur lui-même). */
    publicationDirector: "Tharshan Vishnukumar",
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
