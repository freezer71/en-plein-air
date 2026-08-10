/**
 * Sous-ensemble du registre d'icônes de l'application — COPIE de
 * packages/core/src/icons/index.ts (facture « carte topo » : viewBox 24×24,
 * trait 2, extrémités rondes). Zéro emoji dans la vidéo : tout pictogramme
 * vient d'ici, comme dans l'app.
 */

export interface IconPath {
  d: string;
  /** Path plein (fill) plutôt que tracé (stroke). */
  filled?: boolean;
  strokeWidth?: number;
}

export interface IconDef {
  paths: IconPath[];
}

export const ICON_VIEWBOX = "0 0 24 24";

const CERCLE_9 = "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0Z";
const NUAGE_HAUT =
  "M5.5 14.5 A3.2 3.2 0 0 1 6.1 8.4 A4.9 4.9 0 0 1 15.8 9.1 A3 3 0 0 1 16.5 14.5 Z";

export type NomIcone =
  | "tente"
  | "eau"
  | "groupe"
  | "satellite"
  | "soleil"
  | "peu-nuageux"
  | "orage"
  | "coucher-soleil"
  | "document"
  | "arrivee"
  | "coche"
  | "sentier"
  | "montagne"
  | "boussole"
  | "epingle"
  | "navigation"
  | "alerte"
  | "sac"
  | "cadenas";

export const ICONES: Record<NomIcone, IconDef> = {
  tente: {
    paths: [
      { d: "M3 20 L21 20" },
      { d: "M12 3.5 L4.5 20" },
      { d: "M12 3.5 L19.5 20" },
      { d: "M9 20 L12 12.5 L15 20" },
    ],
  },
  eau: {
    paths: [
      {
        d: "M12 3 C9 7 5.5 11.5 5.5 14.5 A6.5 6.5 0 0 0 18.5 14.5 C18.5 11.5 15 7 12 3 Z",
      },
      { d: "M9 15.5 A3.2 3.2 0 0 0 11.6 18.2" },
    ],
  },
  groupe: {
    paths: [
      { d: "M6 8a3 3 0 1 0 6 0a3 3 0 1 0-6 0Z" },
      { d: "M3.5 20 C3.5 15.5 5.8 13.5 9 13.5 C12.2 13.5 14.5 15.5 14.5 20" },
      { d: "M14 8.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0Z" },
      { d: "M15.5 13.7 C18.8 13.4 20.5 15.5 20.5 20" },
    ],
  },
  satellite: {
    paths: [
      { d: "M12 20 L12 11" },
      { d: "M8.5 20 L15.5 20" },
      { d: "M10.5 9.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0Z", filled: true },
      { d: "M9.3 7.6 A3 3 0 0 0 9.3 11.4" },
      { d: "M14.7 7.6 A3 3 0 0 1 14.7 11.4" },
      { d: "M7.4 6 A5 5 0 0 0 7.4 13" },
      { d: "M16.6 6 A5 5 0 0 1 16.6 13" },
    ],
  },
  soleil: {
    paths: [
      { d: "M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0Z" },
      { d: "M12 2.5 L12 4.8" },
      { d: "M12 19.2 L12 21.5" },
      { d: "M2.5 12 L4.8 12" },
      { d: "M19.2 12 L21.5 12" },
      { d: "M5.3 5.3 L6.9 6.9" },
      { d: "M17.1 17.1 L18.7 18.7" },
      { d: "M18.7 5.3 L17.1 6.9" },
      { d: "M6.9 17.1 L5.3 18.7" },
    ],
  },
  "peu-nuageux": {
    paths: [
      { d: "M6.2 8.8a3 3 0 1 0 6 0a3 3 0 1 0-6 0Z" },
      { d: "M9.2 3.2 L9.2 4.6" },
      { d: "M3.6 8.8 L5 8.8" },
      { d: "M5.2 4.8 L6.2 5.8" },
      { d: "M13.2 4.8 L12.2 5.8" },
      {
        d: "M8 20 A3.2 3.2 0 0 1 8.6 13.9 A4.8 4.8 0 0 1 18 14.6 A3 3 0 0 1 18.7 20 Z",
      },
    ],
  },
  orage: {
    paths: [
      { d: NUAGE_HAUT },
      { d: "M13 16.2 L10.2 19.8 L12.5 19.8 L10.8 22.6" },
    ],
  },
  "coucher-soleil": {
    paths: [
      { d: "M7.5 18 A4.5 4.5 0 0 1 16.5 18" },
      { d: "M3 18 L21 18" },
      { d: "M12 6.5 L12 9" },
      { d: "M5.5 11.5 L7 12.8" },
      { d: "M18.5 11.5 L17 12.8" },
      { d: "M3.5 15 L5.5 15" },
      { d: "M20.5 15 L18.5 15" },
      { d: "M8 21 L16 21" },
    ],
  },
  document: {
    paths: [
      { d: "M6.5 3 L14 3 L19 8 L19 21 L6.5 21 Z" },
      { d: "M14 3 L14 8 L19 8" },
      { d: "M9.5 13 L15.5 13" },
      { d: "M9.5 17 L13.5 17" },
    ],
  },
  arrivee: {
    paths: [
      { d: "M6 3 L6 21" },
      { d: "M6 4 L18 4 L18 12 L6 12 Z" },
      { d: "M6 4 L10 4 L10 8 L6 8 Z", filled: true },
      { d: "M14 4 L18 4 L18 8 L14 8 Z", filled: true },
      { d: "M10 8 L14 8 L14 12 L10 12 Z", filled: true },
    ],
  },
  coche: {
    paths: [{ d: "M4.5 12.8 L9.5 17.8 L19.5 6.2" }],
  },
  sentier: {
    paths: [
      { d: "M5.5 20.5 C6.5 16 10.5 15 12.5 12.5 C14.5 10 13 6.5 18.5 4.5" },
      { d: "M4.2 20.5a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0Z", filled: true },
      { d: "M17.2 4.5a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0Z", filled: true },
    ],
  },
  montagne: {
    paths: [
      { d: "M2 20 L9 7 L13.5 14 L16.5 9.5 L22 20 Z" },
      { d: "M6.9 10.1 L9 7 L11.1 10.1" },
    ],
  },
  boussole: {
    paths: [
      { d: CERCLE_9 },
      { d: "M16.24 7.76 L14.12 14.12 L7.76 16.24 L9.88 9.88 Z" },
      { d: "M11 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0Z", filled: true },
    ],
  },
  epingle: {
    paths: [
      { d: "M12 21 C11.2 18.5 6 13.2 6 9 A6 6 0 0 1 18 9 C18 13.2 12.8 18.5 12 21 Z" },
      { d: "M9.5 9a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0Z" },
    ],
  },
  navigation: {
    paths: [{ d: "M12 3 L19 20 L12 16.2 L5 20 Z", filled: true }],
  },
  alerte: {
    paths: [
      { d: "M12 3.5 L21.5 20 L2.5 20 Z" },
      { d: "M12 10 L12 14.5" },
      { d: "M11 17.5a1 1 0 1 0 2 0a1 1 0 1 0-2 0Z", filled: true },
    ],
  },
  sac: {
    paths: [
      {
        d: "M6 9 C6 5.5 8.5 4 12 4 C15.5 4 18 5.5 18 9 L18 20 A1.5 1.5 0 0 1 16.5 21.5 L7.5 21.5 A1.5 1.5 0 0 1 6 20 Z",
      },
      { d: "M9.5 4.3 C9.5 2 14.5 2 14.5 4.3" },
      { d: "M6 12.5 C9 14 15 14 18 12.5" },
      { d: "M9 15.5 L15 15.5 L15 20 L9 20" },
    ],
  },
  cadenas: {
    paths: [
      {
        d: "M5.5 10.5 L18.5 10.5 A1.5 1.5 0 0 1 20 12 L20 19 A1.5 1.5 0 0 1 18.5 20.5 L5.5 20.5 A1.5 1.5 0 0 1 4 19 L4 12 A1.5 1.5 0 0 1 5.5 10.5 Z",
      },
      { d: "M7.5 10.5 L7.5 7.5 A4.5 4.5 0 0 1 16.5 7.5 L16.5 10.5" },
      { d: "M12 14 L12 17" },
    ],
  },
};

/** Rendu React d'une icône du registre (équivalent du <Icon> de l'app). */
export const Icone: React.FC<{
  nom: NomIcone;
  taille?: number;
  couleur?: string;
  epaisseur?: number;
}> = ({ nom, taille = 20, couleur = "currentColor", epaisseur }) => {
  return (
    <svg
      width={taille}
      height={taille}
      viewBox={ICON_VIEWBOX}
      fill="none"
      style={{ display: "block", flexShrink: 0 }}
      aria-hidden>
      {ICONES[nom].paths.map((p, i) => (
        <path
          key={i}
          d={p.d}
          stroke={p.filled ? "none" : couleur}
          strokeWidth={epaisseur ?? p.strokeWidth ?? 2}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill={p.filled ? couleur : "none"}
        />
      ))}
    </svg>
  );
};
