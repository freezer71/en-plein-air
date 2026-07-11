/**
 * Pictogrammes vectoriels de la checklist — données pures partagées web et
 * mobile (même précédent que buildHourlyChartModel pour le graphe météo).
 * Style commun : trait 2, extrémités et jointures rondes, viewBox 24×24 ;
 * les rendus appliquent stroke=currentColor et fill none (sauf `filled`).
 */

export type ChecklistIconName =
  | "tente"
  | "duvet"
  | "matelas"
  | "rechaud"
  | "cartouche"
  | "popote"
  | "lyophilises"
  | "encas"
  | "gourde"
  | "filtre-eau"
  | "veste-pluie"
  | "housse-pluie"
  | "doudoune"
  | "polaire"
  | "rechange"
  | "chaussettes"
  | "bonnet-gants"
  | "casquette"
  | "frontale"
  | "batterie"
  | "trousse-secours"
  | "couverture-survie"
  | "carte-boussole"
  | "couteau"
  | "creme-solaire"
  | "trousse-hygiene";

export interface IconPath {
  d: string;
  /** Path plein (fill) plutôt que tracé (stroke). */
  filled?: boolean;
  /** Épaisseur de trait spécifique (défaut 2). */
  strokeWidth?: number;
}

export interface IconDef {
  paths: IconPath[];
}

export const ICON_VIEWBOX = "0 0 24 24";

export const CHECKLIST_ICONS: Record<ChecklistIconName, IconDef> = {
  tente: {
    paths: [
      { d: "M2.5 20 12 4.5 21.5 20Z" },
      { d: "M8.5 20 12 12.5 15.5 20" },
    ],
  },
  duvet: {
    paths: [
      { d: "M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" },
      { d: "M6 8h12" },
      { d: "M15 8v13" },
    ],
  },
  matelas: {
    paths: [
      { d: "M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16Z" },
      { d: "M12 8a4 4 0 1 1-4 4" },
      { d: "M12 12h.01", strokeWidth: 2.5 },
    ],
  },
  rechaud: {
    paths: [
      { d: "M6.5 13h11l-1.5 5h-8Z" },
      { d: "M9 20.5h6" },
      { d: "M12 20.5V18" },
      { d: "M9 10V8" },
      { d: "M12 9.5V6" },
      { d: "M15 10V8" },
    ],
  },
  cartouche: {
    paths: [
      { d: "M7 10v8a3 3 0 0 0 3 3h4a3 3 0 0 0 3-3v-8c0-2-1.8-3.2-5-3.2S7 8 7 10Z" },
      { d: "M10.5 4h3v2.8h-3Z" },
      { d: "M7 13h10" },
    ],
  },
  popote: {
    paths: [
      { d: "M5 10h14v6.5a3.5 3.5 0 0 1-3.5 3.5h-7A3.5 3.5 0 0 1 5 16.5Z" },
      { d: "M3.5 10h17" },
      { d: "M10.5 6.5h3" },
      { d: "M12 6.5V10" },
    ],
  },
  lyophilises: {
    paths: [
      { d: "M7.5 8C6.5 12 5.5 14 5.5 17a3 3 0 0 0 3 3h7a3 3 0 0 0 3-3c0-3-1-5-2-9" },
      { d: "M7.5 8V4.5h9V8" },
      { d: "M7.5 8h9" },
      { d: "M10 14h4" },
    ],
  },
  encas: {
    paths: [
      { d: "M4.5 9h15a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1Z" },
      { d: "M9.5 9v6" },
      { d: "M14.5 9v6" },
    ],
  },
  gourde: {
    paths: [
      { d: "M10 3h4v3h-4Z" },
      { d: "M10 6h4c1.6 1.8 2.4 4.2 2.4 7.5 0 4.5-1.3 7.5-4.4 7.5s-4.4-3-4.4-7.5C7.6 10.2 8.4 7.8 10 6Z" },
      { d: "M8 13.5h8" },
    ],
  },
  "filtre-eau": {
    paths: [
      { d: "M9 3.5h6V13a3 3 0 0 1-6 0Z" },
      { d: "M9 7h6" },
      { d: "M12 16v2.5" },
      { d: "M12 22.5c1.1 0 1.9-.8 1.9-1.8 0-1.1-1.9-2.7-1.9-2.7s-1.9 1.6-1.9 2.7c0 1 .8 1.8 1.9 1.8Z", filled: true },
    ],
  },
  "veste-pluie": {
    paths: [
      { d: "M9 4.5C9 6 15 6 15 4.5L19.5 8l-2 3.5L16 10v10H8V10l-1.5 1.5-2-3.5Z" },
      { d: "M12 9v11" },
      { d: "M9 4.5a3 3 0 0 1 6 0" },
    ],
  },
  "housse-pluie": {
    paths: [
      { d: "M5 15a7 7 0 0 1 14 0v3a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2Z" },
      { d: "M7.5 4.5 6.5 6.5" },
      { d: "M12 3v2" },
      { d: "M16.5 4.5l1 2" },
    ],
  },
  doudoune: {
    paths: [
      { d: "M9 4 4.5 7.5l2 3.5L8 10v10h8V10l1.5 1 2-3.5L15 4c-1 1.8-5 1.8-6 0Z" },
      { d: "M8 13.5c1.3 1 6.7 1 8 0" },
      { d: "M8 17c1.3 1 6.7 1 8 0" },
    ],
  },
  polaire: {
    paths: [
      { d: "M9 4 4.5 7.5l2 3.5L8 10v10h8V10l1.5 1 2-3.5L15 4c-1 1.8-5 1.8-6 0Z" },
      { d: "M12 8.5V15" },
      { d: "M10 4.7 12 8.5l2-3.8" },
    ],
  },
  rechange: {
    paths: [
      { d: "M8.5 4.5 3.5 7l1.8 3.4 2.2-1v10h9v-10l2.2 1L20.5 7l-5-2.5c-1 1.6-5.5 1.6-7 0Z" },
      { d: "M7.5 15.5h9" },
    ],
  },
  chaussettes: {
    paths: [
      { d: "M9 3h6v9l2.8 2.8a3.7 3.7 0 1 1-5.2 5.2L9 16.4Z" },
      { d: "M9 6.5h6" },
    ],
  },
  "bonnet-gants": {
    paths: [
      { d: "M5.5 15a6.5 6.5 0 0 1 13 0" },
      { d: "M4.5 15h15v3.5h-15Z" },
      { d: "M12 8.5a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6Z" },
    ],
  },
  casquette: {
    paths: [
      { d: "M4.5 13.5a7.5 7.5 0 0 1 15 0v1h-15Z" },
      { d: "M19.5 14.5c2 .4 2 2.5-.5 2.5H12" },
      { d: "M12 6v-1.5" },
    ],
  },
  frontale: {
    paths: [
      { d: "M3.5 13c0-3.5 3.8-5.5 8.5-5.5s8.5 2 8.5 5.5" },
      { d: "M9 11h6v4.5H9Z" },
      { d: "M12 18.5V21" },
      { d: "M8 17.5 6.5 19" },
      { d: "M16 17.5l1.5 1.5" },
    ],
  },
  batterie: {
    paths: [
      { d: "M6 4.5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2Z" },
      { d: "M13.2 7.5 9 12.7h3l-1.2 3.8 4.2-5.2h-3Z", filled: true },
    ],
  },
  "trousse-secours": {
    paths: [
      { d: "M4 8h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z" },
      { d: "M9 8V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v2" },
      { d: "M12 11v6" },
      { d: "M9 14h6" },
    ],
  },
  "couverture-survie": {
    paths: [
      { d: "M5 6h14v12H5Z" },
      { d: "M8 18 18 8" },
      { d: "M5 12l6 6" },
      { d: "M12 6l7 7" },
    ],
  },
  "carte-boussole": {
    paths: [
      { d: "M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20Z" },
      { d: "M9 4v13.5" },
      { d: "M15 6.5V20" },
      { d: "M12 13.2l1.8-3.6-3.6 1.8Z", filled: true },
    ],
  },
  couteau: {
    paths: [
      { d: "M5 14.5h14a2.25 2.25 0 0 1 0 4.5H5a2.25 2.25 0 0 1 0-4.5Z" },
      { d: "M8 14.5 15.5 6a2.1 2.1 0 0 1 3 3l-5 5.5" },
      { d: "M8.5 16.7h3", strokeWidth: 1.5 },
    ],
  },
  "creme-solaire": {
    paths: [
      { d: "M9.5 10h5v9a1.5 1.5 0 0 1-1.5 1.5h-2A1.5 1.5 0 0 1 9.5 19Z" },
      { d: "M10 7h4v3h-4Z" },
      { d: "M12 4.5V3" },
      { d: "M8.5 5.5 7.5 4.5" },
      { d: "M15.5 5.5l1-1" },
      { d: "M9.5 15h5" },
    ],
  },
  "trousse-hygiene": {
    paths: [
      { d: "M5 10.5h14V18a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 18Z" },
      { d: "M5 10.5C5 8.5 8 7.5 12 7.5s7 1 7 3" },
      { d: "M12 7.5v-2" },
      { d: "M12 14v3" },
    ],
  },
};
