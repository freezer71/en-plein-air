/**
 * Identité légale et informations d’hébergement, centralisées pour les pages
 * légales du site (confidentialité, mentions légales, CGU, cookies, suppression
 * de compte). Le mobile pointe vers ces mêmes pages web.
 *
 * Éditeur : entreprise individuelle exploitée sous le nom commercial « Kouma
 * Labs ». Le site affiche le nom commercial et le SIRET ; l'identité civile de
 * l'exploitant reste consultable sur le registre public
 * annuaire-entreprises.data.gouv.fr via ce SIRET.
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

  /** Éditeur du site — entreprise individuelle, désignée par son nom commercial. */
  editor: {
    name: "Kouma Labs",
    status: "Entreprise individuelle",
    siret: "984 733 204 00015",
    /** Directeur de la publication (l’éditeur lui-même). */
    publicationDirector: "Kouma Labs",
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
