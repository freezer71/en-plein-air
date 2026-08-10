/**
 * Fontes de la charte : Fraunces (display) + Archivo (body), comme le site.
 * Chargées via @remotion/google-fonts — disponibles au rendu sans réseau CDN
 * côté page (le bundler les embarque).
 */

import { loadFont as loadFraunces } from "@remotion/google-fonts/Fraunces";
import { loadFont as loadArchivo } from "@remotion/google-fonts/Archivo";

const fraunces = loadFraunces("normal", {
  weights: ["600", "700", "900"],
  subsets: ["latin", "latin-ext"],
});

const archivo = loadArchivo("normal", {
  weights: ["400", "500", "600", "700"],
  subsets: ["latin", "latin-ext"],
});

export const FRAUNCES = fraunces.fontFamily;
export const ARCHIVO = archivo.fontFamily;
