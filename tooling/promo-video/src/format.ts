/** Les deux déclinaisons de la vidéo. Le 9:16 est le format principal. */
export type Format = "9x16" | "16x9";

export const DIMENSIONS: Record<Format, { largeur: number; hauteur: number }> = {
  "9x16": { largeur: 1080, hauteur: 1920 },
  "16x9": { largeur: 1920, hauteur: 1080 },
};
