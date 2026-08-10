/**
 * Charte graphique de la vidéo — dérivée du design du site et de l'app
 * (apps/web/src/app/globals.css) : « carte topographique vivante ».
 * Papier crème des cartes topo, encre vert sapin, rouge du balisage GR.
 */

export interface Palette {
  paper: string;
  paperRaised: string;
  paperSunken: string;
  ink: string;
  inkSoft: string;
  inkFaint: string;
  blaze: string;
  blazeSoft: string;
  contour: string;
  trace: string;
}

/** Palette claire (jour). */
export const CLAIR: Palette = {
  paper: "#f6f3ea",
  paperRaised: "#fffdf6",
  paperSunken: "#ede8da",
  ink: "#1e3a2b",
  inkSoft: "#4c6357",
  inkFaint: "#8a9a90",
  blaze: "#c0331b",
  blazeSoft: "#e8d5cf",
  contour: "#dcd4bf",
  trace: "#c0331b",
};

/** Palette encre (cartons, nuit, CTA). */
export const SOMBRE: Palette = {
  paper: "#131a15",
  paperRaised: "#1b241e",
  paperSunken: "#0d120f",
  ink: "#e9e6da",
  inkSoft: "#a9b5ac",
  inkFaint: "#6d7a71",
  blaze: "#e4593f",
  blazeSoft: "#4a2018",
  contour: "#243028",
  trace: "#e4593f",
};

/** Verts des faces de montagne du logo epa-mark. */
export const MONTAGNE_FONCE = "#1e3a2b";
export const MONTAGNE_CLAIR = "#2e5b45";
export const MONTAGNE_ARRIERE = "#3f6150";

/** Coque du téléphone (fixe dans les deux thèmes, comme sur le site). */
export const COQUE = "#141b16";
