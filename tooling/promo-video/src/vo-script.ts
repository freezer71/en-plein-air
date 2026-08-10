/**
 * Script de la voix off — 8 clips, voix Marie - Happy (Voxtral).
 * Narration mixte : la voix marque ouvre (v1, v2) et referme (v8),
 * la randonneuse parle en « je » entre les deux (v3 à v7).
 *
 * Lu par scripts/genere-vo.mjs (Node 24, type-stripping natif) : toute
 * modification de texte impose de régénérer les clips (`npm run vo`).
 */

export interface LigneVo {
  slug: string;
  /** "marque" = narratrice omnisciente, "je" = la randonneuse. */
  registre: "marque" | "je";
  texte: string;
}

export const SCRIPT_VO: readonly LigneVo[] = [
  {
    slug: "v1-aube",
    registre: "marque",
    texte: "Il y a des matins où la montagne appelle.",
  },
  {
    slug: "v2-randonneuse",
    registre: "marque",
    texte: "Elle, elle répond. Avec une seule chose en poche.",
  },
  {
    slug: "v3-guidage",
    registre: "je",
    texte: "Je suis la flèche : elle colle au sentier, jamais au vol d'oiseau.",
  },
  {
    slug: "v4-horsligne",
    registre: "je",
    texte: "Pas ma randonnée : tracés, météo, points d'eau… tout reste lisible.",
  },
  {
    slug: "v5-meteo",
    registre: "je",
    texte: "Et la météo, c'est celle du sentier, pas celle de la vallée.",
  },
  {
    slug: "v6-bivouac",
    registre: "je",
    texte: "Ce soir, un emplacement suggéré, pas deviné. Pente douce, l'eau pas loin.",
  },
  {
    slug: "v7-bonus",
    registre: "je",
    texte: "Mes étapes sont prêtes, ma checklist aussi. Et mon GPX ? Un vrai sentier.",
  },
  {
    slug: "v8-cta",
    registre: "marque",
    texte: "En Plein Air, disponible sur iOS. La montagne, balisée dans votre poche.",
  },
] as const;
