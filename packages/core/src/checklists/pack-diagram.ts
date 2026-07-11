/**
 * Coupe latérale du sac à dos (le dos du randonneur est à gauche) : un
 * contour décoratif et sept zones de rangement surlignables. Données pures
 * partagées web et mobile, comme les pictogrammes.
 */

export type PackZone =
  | "fond"
  | "dos"
  | "milieu"
  | "haut"
  | "rabat"
  | "poches"
  | "exterieur";

/** Ordre pédagogique de remplissage du sac. */
export const ZONE_ORDER: readonly PackZone[] = [
  "fond",
  "dos",
  "milieu",
  "haut",
  "rabat",
  "poches",
  "exterieur",
];

export interface PackZoneShape {
  zone: PackZone;
  path: string;
  label: { x: number; y: number };
}

export const PACK_DIAGRAM: {
  viewBox: string;
  /** Silhouette du sac : corps, rabat, poche avant, matelas sanglé dessous. */
  outlinePath: string;
  zones: PackZoneShape[];
} = {
  viewBox: "0 0 240 320",
  outlinePath: [
    // Corps du sac (dos à gauche, face avant bombée à droite).
    "M62 80C62 60 76 46 100 44L150 40C178 38 198 54 198 78V238C198 264 184 280 156 280H100C76 280 62 266 62 242Z",
    // Rabat par-dessus l'ouverture.
    "M58 72C58 46 80 30 118 28C160 26 202 40 202 70C202 78 196 84 186 84H74C64 84 58 80 58 72Z",
    // Poche avant.
    "M198 150C214 156 222 170 222 190C222 214 212 230 198 234",
    // Matelas roulé sanglé sous le sac, avec ses deux sangles.
    "M74 292H186A10 10 0 0 1 186 312H74A10 10 0 0 1 74 292Z",
    "M96 280V314",
    "M164 280V314",
  ].join(" "),
  zones: [
    {
      zone: "fond",
      path: "M66 240H192V260C192 270 184 276 172 276H86C74 276 66 270 66 260Z",
      label: { x: 129, y: 260 },
    },
    {
      zone: "dos",
      path: "M66 88H92V236H66Z",
      label: { x: 79, y: 164 },
    },
    {
      zone: "milieu",
      path: "M96 140H192V236H96Z",
      label: { x: 144, y: 190 },
    },
    {
      zone: "haut",
      path: "M96 88H192V136H96Z",
      label: { x: 144, y: 114 },
    },
    {
      zone: "rabat",
      path: "M66 40C90 32 150 30 194 40C198 52 198 66 194 76H70C64 66 63 52 66 40Z",
      label: { x: 130, y: 58 },
    },
    {
      zone: "poches",
      path: "M200 154C212 160 218 172 218 190C218 210 210 224 200 230Z",
      // Étiquette sous la poche : dedans, elle déborderait du cadre.
      label: { x: 209, y: 245 },
    },
    {
      zone: "exterieur",
      path: "M76 294H184A8 8 0 0 1 184 310H76A8 8 0 0 1 76 294Z",
      label: { x: 130, y: 303 },
    },
  ],
};
