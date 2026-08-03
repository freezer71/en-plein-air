/**
 * Registre d'icônes de l'interface — données pures partagées web et mobile,
 * même précédent que CHECKLIST_ICONS.
 *
 * Facture unique « carte topo » : viewBox 24×24, trait 2, extrémités et
 * jointures rondes, dessin minimal. Les rendus appliquent stroke=currentColor
 * (ou la couleur passée en prop) et fill none, sauf `filled`.
 *
 * Aucun emoji dans l'application : tout pictogramme d'interface vient d'ici.
 * Les cercles et rectangles sont exprimés en paths pour que le registre reste
 * une simple liste de `d` rendable à l'identique par react-native-svg et le DOM.
 */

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

/** Codes météo : sous-ensemble renvoyé par `weatherCodeInfo`. */
export type WeatherIconName =
  | "soleil"
  | "peu-nuageux"
  | "couvert"
  | "brouillard"
  | "bruine"
  | "pluie"
  | "neige"
  | "averses"
  | "averses-neige"
  | "orage";

export type UiIconName =
  | WeatherIconName
  // Terrain et points d'intérêt
  | "tente"
  | "eau"
  | "camp"
  | "ravitaillement"
  | "repos"
  | "point-de-vue"
  | "epingle"
  | "montagne"
  | "sentier"
  | "coucher-soleil"
  | "feuille"
  // Navigation et actions
  | "fermer"
  | "coche"
  | "poubelle"
  | "carte"
  | "liste"
  | "sac"
  | "boussole"
  | "cube"
  | "plein-ecran"
  | "cible"
  | "plus"
  | "moins"
  | "fleche-gauche"
  | "fleche-droite"
  | "fleche-bas"
  | "lien-externe"
  | "telechargement"
  | "imprimante"
  | "document"
  | "navigation"
  | "grille"
  | "lune"
  | "couches"
  // États et statuts
  | "alerte"
  | "interdit"
  | "info"
  | "arrivee"
  | "cadenas"
  | "globe"
  | "etoile"
  | "etoile-contour"
  | "satellite"
  | "groupe"
  | "photo"
  | "oeil"
  | "oeil-barre";

/** Cercle plein cadre, réutilisé par les pastilles d'état (r = 9). */
const CERCLE_9 = "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0Z";

/** Nuage posé au sol du cadre — météo sans précipitation. */
const NUAGE_BAS =
  "M5.5 18 A3.5 3.5 0 0 1 6.2 11.3 A5.2 5.2 0 0 1 16.4 12 A3.2 3.2 0 0 1 17.2 18 Z";

/** Nuage remonté, pour laisser la place aux précipitations dessous. */
const NUAGE_HAUT =
  "M5.5 14.5 A3.2 3.2 0 0 1 6.1 8.4 A4.9 4.9 0 0 1 15.8 9.1 A3 3 0 0 1 16.5 14.5 Z";

/** Étoile à 5 branches (R 8,5 / r 3,25), partagée pleine et en contour. */
const ETOILE =
  "M12 3.5 L13.91 9.37 L20.08 9.37 L15.09 13 L17 18.88 L12 15.25 L7 18.88 L8.91 13 L3.92 9.37 L10.09 9.37 Z";

/** Flocon en croix, centré sur (x, y). */
function flocon(x: number, y: number, r = 1.2): IconPath[] {
  return [
    { d: `M${x - r} ${y} L${x + r} ${y}` },
    { d: `M${x} ${y - r} L${x} ${y + r}` },
  ];
}

export const UI_ICONS: Record<UiIconName, IconDef> = {
  // ── Météo ──────────────────────────────────────────────────────────────────
  /** Ciel clair : disque et huit rayons. */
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
  /** Peu nuageux : soleil haut, nuage en contrebas. */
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
  /** Couvert : nuage seul, pleine largeur. */
  couvert: { paths: [{ d: NUAGE_BAS }] },
  /** Brouillard : bancs horizontaux décalés. */
  brouillard: {
    paths: [
      { d: "M3.5 8 L15.5 8" },
      { d: "M8 11.8 L20.5 11.8" },
      { d: "M3.5 15.6 L16.5 15.6" },
      { d: "M8.5 19.4 L20.5 19.4" },
    ],
  },
  /** Bruine : nuage et gouttes courtes. */
  bruine: {
    paths: [
      { d: NUAGE_HAUT },
      { d: "M8.5 17 L8 18.8" },
      { d: "M12 17 L11.5 18.8" },
      { d: "M15.5 17 L15 18.8" },
    ],
  },
  /** Pluie : nuage et trois filets réguliers. */
  pluie: {
    paths: [
      { d: NUAGE_HAUT },
      { d: "M8.5 16.8 L7.4 20.6" },
      { d: "M12 16.8 L10.9 20.6" },
      { d: "M15.5 16.8 L14.4 20.6" },
    ],
  },
  /** Averses : filets irréguliers, plus inclinés que la pluie continue. */
  averses: {
    paths: [
      { d: NUAGE_HAUT },
      { d: "M8.8 16.8 L7 21" },
      { d: "M11.8 17.4 L10.8 20" },
      { d: "M14.8 16.8 L13 21" },
    ],
  },
  /** Neige : nuage et trois flocons en quinconce. */
  neige: {
    paths: [
      { d: NUAGE_HAUT },
      ...flocon(8.8, 18.6),
      ...flocon(12, 20.6),
      ...flocon(15.2, 18.6),
    ],
  },
  /** Averses de neige : deux flocons et un filet de pluie. */
  "averses-neige": {
    paths: [
      { d: NUAGE_HAUT },
      ...flocon(9.5, 19),
      { d: "M12 17 L11.2 20.8" },
      ...flocon(14.5, 19),
    ],
  },
  /** Orage : nuage et éclair brisé. */
  orage: {
    paths: [
      { d: NUAGE_HAUT },
      { d: "M13 16.2 L10.2 19.8 L12.5 19.8 L10.8 22.6" },
    ],
  },

  // ── Terrain et points d'intérêt ────────────────────────────────────────────
  /**
   * Tente A : toile, porte en V, sol débordant. Le sol qui dépasse des flancs
   * est délibéré : un triangle fermé à mât central se lisait comme le panneau
   * d'alerte, avec lequel la tente voisine sur les cartes.
   */
  tente: {
    paths: [
      { d: "M3 20 L21 20" },
      { d: "M12 3.5 L4.5 20" },
      { d: "M12 3.5 L19.5 20" },
      { d: "M9 20 L12 12.5 L15 20" },
    ],
  },
  /**
   * Point d'eau : goutte avec un léger reflet. Le bulbe se ferme par le bas
   * (sweep 0) : en sweep 1, l'arc repassait au-dessus des flancs et la goutte
   * se lisait comme un chevron.
   */
  eau: {
    paths: [
      {
        d: "M12 3 C9 7 5.5 11.5 5.5 14.5 A6.5 6.5 0 0 0 18.5 14.5 C18.5 11.5 15 7 12 3 Z",
      },
      { d: "M9 15.5 A3.2 3.2 0 0 0 11.6 18.2" },
    ],
  },
  /** Aire de camping officielle : tente + pin, posés sur le sol. */
  camp: {
    paths: [
      { d: "M3 20 L21 20" },
      { d: "M7 9 L3.5 20 L10.5 20 Z" },
      { d: "M7 9 L7 20" },
      { d: "M17 7 L13.5 15 L20.5 15 Z" },
      { d: "M17 15 L17 20" },
    ],
  },
  /** Ravitaillement : miche de pain (dôme grigné). */
  ravitaillement: {
    paths: [
      { d: "M3.5 15 C3.5 10 7 8 12 8 C17 8 20.5 10 20.5 15 Z" },
      { d: "M8 10 L6.5 14" },
      { d: "M12 9.2 L10.5 14" },
      { d: "M16 10 L14.5 14" },
    ],
  },
  /** Pause : tasse fumante avec anse. */
  repos: {
    paths: [
      {
        d: "M6.5 9 L16.5 9 L15 19 A1.2 1.2 0 0 1 13.8 20 L9.2 20 A1.2 1.2 0 0 1 8 19 Z",
      },
      { d: "M16.5 11 C19 11 19 16 16.5 16" },
      { d: "M9.5 3 C10.3 4 8.7 5 9.5 6.2" },
      { d: "M13 3 C13.8 4 12.2 5 13 6.2" },
    ],
  },
  /** Point de vue : demi-soleil se levant derrière une crête. */
  "point-de-vue": {
    paths: [
      { d: "M7 18 A5 5 0 0 1 17 18" },
      { d: "M12 6 L12 9" },
      { d: "M4.5 11 L6.3 12.4" },
      { d: "M19.5 11 L17.7 12.4" },
      { d: "M2 18 L9 18 L12 15 L15 18 L22 18" },
    ],
  },
  /** Épingle carto : goutte inversée + œilleton. */
  epingle: {
    paths: [
      { d: "M12 21 C11.2 18.5 6 13.2 6 9 A6 6 0 0 1 18 9 C18 13.2 12.8 18.5 12 21 Z" },
      { d: "M9.5 9a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0Z" },
    ],
  },
  /** Relief : deux sommets, neige sur le plus haut. */
  montagne: {
    paths: [
      { d: "M2 20 L9 7 L13.5 14 L16.5 9.5 L22 20 Z" },
      { d: "M6.9 10.1 L9 7 L11.1 10.1" },
    ],
  },
  /** Sentier : tracé sinueux entre un départ et une arrivée. */
  sentier: {
    paths: [
      { d: "M5.5 20.5 C6.5 16 10.5 15 12.5 12.5 C14.5 10 13 6.5 18.5 4.5" },
      { d: "M4.2 20.5a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0Z", filled: true },
      { d: "M17.2 4.5a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0Z", filled: true },
    ],
  },
  /** Coucher de soleil : demi-soleil sur l'horizon et son reflet. */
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
  /** Milieu naturel sensible : feuille et sa nervure. */
  feuille: {
    paths: [
      {
        d: "M4.5 19.5 C4.5 11.5 9.5 5.5 19.5 4.5 C18.5 14.5 12.5 19.5 4.5 19.5 Z",
      },
      { d: "M4.5 19.5 C8 16 11.5 13 16 10.5" },
    ],
  },

  // ── Navigation et actions ──────────────────────────────────────────────────
  /** Fermer : croix. */
  fermer: {
    paths: [{ d: "M6 6 L18 18" }, { d: "M6 18 L18 6" }],
  },
  /** Validé : coche. */
  coche: {
    paths: [{ d: "M4.5 12.8 L9.5 17.8 L19.5 6.2" }],
  },
  /** Poubelle : couvercle, poignée, corps évasé nervuré. */
  poubelle: {
    paths: [
      { d: "M4 7 L20 7" },
      { d: "M10 7 L10 4 L14 4 L14 7" },
      { d: "M6 7 L7 20 A1 1 0 0 0 8 21 L16 21 A1 1 0 0 0 17 20 L18 7" },
      { d: "M10 11 L10.5 17" },
      { d: "M14 11 L13.5 17" },
    ],
  },
  /** Carte pliée : trois panneaux et leurs plis. */
  carte: {
    paths: [
      { d: "M9 4 L3 6 L3 20 L9 18 L15 20 L21 18 L21 4 L15 6 Z" },
      { d: "M9 4 L9 18" },
      { d: "M15 6 L15 20" },
    ],
  },
  /** Liste : trois lignes à puces. */
  liste: {
    paths: [
      { d: "M8 6 L20 6" },
      { d: "M8 12 L20 12" },
      { d: "M8 18 L20 18" },
      { d: "M2.8 6a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0Z", filled: true },
      { d: "M2.8 12a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0Z", filled: true },
      { d: "M2.8 18a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0Z", filled: true },
    ],
  },
  /** Sac à dos : corps, anse, rabat, poche frontale. */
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
  /** Boussole : cadran + aiguille losange. */
  boussole: {
    paths: [
      { d: CERCLE_9 },
      { d: "M16.24 7.76 L14.12 14.12 L7.76 16.24 L9.88 9.88 Z" },
      { d: "M11 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0Z", filled: true },
    ],
  },
  /** Cube isométrique : évoque la vue 3D (distinct de la montagne = relief). */
  cube: {
    paths: [
      { d: "M12 2.5 L20.5 7 L20.5 17 L12 21.5 L3.5 17 L3.5 7 Z" },
      { d: "M12 21.5 L12 11.5" },
      { d: "M12 11.5 L20.5 7" },
      { d: "M12 11.5 L3.5 7" },
    ],
  },
  /** Plein écran : quatre équerres d'angle. */
  "plein-ecran": {
    paths: [
      { d: "M4 9 L4 5.5 A1.5 1.5 0 0 1 5.5 4 L9 4" },
      { d: "M15 4 L18.5 4 A1.5 1.5 0 0 1 20 5.5 L20 9" },
      { d: "M20 15 L20 18.5 A1.5 1.5 0 0 1 18.5 20 L15 20" },
      { d: "M9 20 L5.5 20 A1.5 1.5 0 0 1 4 18.5 L4 15" },
    ],
  },
  /** Recentrer : réticule de visée sur la position. */
  cible: {
    paths: [
      { d: "M5 12a7 7 0 1 0 14 0a7 7 0 1 0-14 0Z" },
      { d: "M12 2.5 L12 6" },
      { d: "M12 18 L12 21.5" },
      { d: "M2.5 12 L6 12" },
      { d: "M18 12 L21.5 12" },
      { d: "M10.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0Z", filled: true },
    ],
  },
  /** Incrémenter : croix. */
  plus: {
    paths: [{ d: "M12 5 L12 19" }, { d: "M5 12 L19 12" }],
  },
  /** Décrémenter : barre. */
  moins: {
    paths: [{ d: "M5 12 L19 12" }],
  },
  /** Retour : flèche vers la gauche. */
  "fleche-gauche": {
    paths: [{ d: "M20 12 L4 12" }, { d: "M10 6 L4 12 L10 18" }],
  },
  /** Suite : flèche vers la droite. */
  "fleche-droite": {
    paths: [{ d: "M4 12 L20 12" }, { d: "M14 6 L20 12 L14 18" }],
  },
  /** Descendre : flèche vers le bas. */
  "fleche-bas": {
    paths: [{ d: "M12 4 L12 20" }, { d: "M6 14 L12 20 L18 14" }],
  },
  /** Lien sortant : cadre échancré et flèche vers le coin haut droit. */
  "lien-externe": {
    paths: [
      { d: "M14 4 L20 4 L20 10" },
      { d: "M20 4 L11.5 12.5" },
      {
        d: "M17.5 14 L17.5 19 A1.5 1.5 0 0 1 16 20.5 L5.5 20.5 A1.5 1.5 0 0 1 4 19 L4 8.5 A1.5 1.5 0 0 1 5.5 7 L10 7",
      },
    ],
  },
  /** Téléchargement : flèche descendante posée sur un socle. */
  telechargement: {
    paths: [
      { d: "M12 3.5 L12 15.5" },
      { d: "M6.8 10.3 L12 15.5 L17.2 10.3" },
      { d: "M4.5 20.5 L19.5 20.5" },
    ],
  },
  /** Imprimante : corps échancré, feuille entrante et feuille sortante. */
  imprimante: {
    paths: [
      { d: "M7.5 9.5 L7.5 4.5 L16.5 4.5 L16.5 9.5" },
      { d: "M4 9.5 L20 9.5 L20 16.5 L16.5 16.5" },
      { d: "M7.5 16.5 L4 16.5 L4 9.5" },
      { d: "M7.5 13.5 L16.5 13.5 L16.5 20.5 L7.5 20.5 Z" },
    ],
  },
  /** Document : feuille au coin plié et deux lignes de texte. */
  document: {
    paths: [
      { d: "M6.5 3 L14 3 L19 8 L19 21 L6.5 21 Z" },
      { d: "M14 3 L14 8 L19 8" },
      { d: "M9.5 13 L15.5 13" },
      { d: "M9.5 17 L13.5 17" },
    ],
  },
  /** Cap : flèche de navigation pleine (position et orientation). */
  navigation: {
    paths: [{ d: "M12 3 L19 20 L12 16.2 L5 20 Z", filled: true }],
  },
  /** Grille d'actions du guidage : quatre tuiles carrées. */
  grille: {
    paths: [
      { d: "M4 4 L10 4 L10 10 L4 10 Z" },
      { d: "M14 4 L20 4 L20 10 L14 10 Z" },
      { d: "M4 14 L10 14 L10 20 L4 20 Z" },
      { d: "M14 14 L20 14 L20 20 L14 20 Z" },
    ],
  },
  /** Écran nuit : croissant de lune. */
  lune: {
    paths: [
      { d: "M20 14.5 A8.5 8.5 0 1 1 9.5 4 A7 7 0 0 0 20 14.5 Z" },
    ],
  },
  /** Fond de carte : pile de trois couches rhombiques. */
  couches: {
    paths: [
      { d: "M12 3 L21 8 L12 13 L3 8 Z" },
      { d: "M3 12.5 L12 17.5 L21 12.5" },
      { d: "M3 17 L12 22 L21 17" },
    ],
  },

  // ── États et statuts ───────────────────────────────────────────────────────
  /** Alerte : triangle + point d'exclamation. */
  alerte: {
    paths: [
      { d: "M12 3.5 L21.5 20 L2.5 20 Z" },
      { d: "M12 10 L12 14.5" },
      { d: "M11 17.5a1 1 0 1 0 2 0a1 1 0 1 0-2 0Z", filled: true },
    ],
  },
  /** Interdit : disque barré. */
  interdit: {
    paths: [{ d: CERCLE_9 }, { d: "M5.6 5.6 L18.4 18.4" }],
  },
  /** Information : disque, hampe et point. */
  info: {
    paths: [
      { d: CERCLE_9 },
      { d: "M12 11 L12 16.5" },
      { d: "M11 7.9a1 1 0 1 0 2 0a1 1 0 1 0-2 0Z", filled: true },
    ],
  },
  /** Arrivée : fanion à damier sur son mât. */
  arrivee: {
    paths: [
      { d: "M6 3 L6 21" },
      { d: "M6 4 L18 4 L18 12 L6 12 Z" },
      { d: "M6 4 L10 4 L10 8 L6 8 Z", filled: true },
      { d: "M14 4 L18 4 L18 8 L14 8 Z", filled: true },
      { d: "M10 8 L14 8 L14 12 L10 12 Z", filled: true },
    ],
  },
  /** Privé : cadenas fermé. */
  cadenas: {
    paths: [
      {
        d: "M5.5 10.5 L18.5 10.5 A1.5 1.5 0 0 1 20 12 L20 19 A1.5 1.5 0 0 1 18.5 20.5 L5.5 20.5 A1.5 1.5 0 0 1 4 19 L4 12 A1.5 1.5 0 0 1 5.5 10.5 Z",
      },
      { d: "M7.5 10.5 L7.5 7.5 A4.5 4.5 0 0 1 16.5 7.5 L16.5 10.5" },
      { d: "M12 14 L12 17" },
    ],
  },
  /** Publié : globe, méridiens et parallèles. */
  globe: {
    paths: [
      { d: CERCLE_9 },
      { d: "M3.6 9 L20.4 9" },
      { d: "M3.6 15 L20.4 15" },
      { d: "M12 3 C8.8 6.2 8.8 17.8 12 21" },
      { d: "M12 3 C15.2 6.2 15.2 17.8 12 21" },
    ],
  },
  /** Favori actif : étoile pleine. */
  etoile: {
    paths: [{ d: ETOILE, filled: true }],
  },
  /** Favori inactif : étoile en contour. */
  "etoile-contour": {
    paths: [{ d: ETOILE }],
  },
  /** Signal / hors-ligne : antenne émettant des ondes. */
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
  /** Groupe : deux silhouettes. */
  groupe: {
    paths: [
      { d: "M6 8a3 3 0 1 0 6 0a3 3 0 1 0-6 0Z" },
      { d: "M3.5 20 C3.5 15.5 5.8 13.5 9 13.5 C12.2 13.5 14.5 15.5 14.5 20" },
      { d: "M14 8.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0Z" },
      { d: "M15.5 13.7 C18.8 13.4 20.5 15.5 20.5 20" },
    ],
  },
  /** Photo : appareil, viseur, objectif. */
  photo: {
    paths: [
      {
        d: "M4 8.5 L20 8.5 A1.5 1.5 0 0 1 21.5 10 L21.5 18 A1.5 1.5 0 0 1 20 19.5 L4 19.5 A1.5 1.5 0 0 1 2.5 18 L2.5 10 A1.5 1.5 0 0 1 4 8.5 Z",
      },
      { d: "M8 8.5 L9.2 5.8 L14.8 5.8 L16 8.5" },
      { d: "M8.7 14a3.3 3.3 0 1 0 6.6 0a3.3 3.3 0 1 0-6.6 0Z" },
    ],
  },
  /** Œil visible : amande + pupille. */
  oeil: {
    paths: [
      {
        d: "M2 12 C5.5 6.5 8.8 5 12 5 C15.2 5 18.5 6.5 22 12 C18.5 17.5 15.2 19 12 19 C8.8 19 5.5 17.5 2 12 Z",
      },
      { d: "M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0Z" },
    ],
  },
  /** Œil masqué : amande + pupille barrées. */
  "oeil-barre": {
    paths: [
      {
        d: "M2 12 C5.5 6.5 8.8 5 12 5 C15.2 5 18.5 6.5 22 12 C18.5 17.5 15.2 19 12 19 C8.8 19 5.5 17.5 2 12 Z",
      },
      { d: "M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0Z" },
      { d: "M4 4 L20 20" },
    ],
  },
};

/**
 * Icône sérialisée en `<svg>` — pour les marqueurs MapLibre et les infobulles,
 * dont le contenu est injecté en HTML brut (pas de rendu React possible).
 */
export function iconSvgMarkup(
  name: UiIconName,
  options: { size?: number; color?: string; strokeWidth?: number } = {},
): string {
  const { size = 20, color = "currentColor", strokeWidth } = options;
  const paths = UI_ICONS[name].paths
    .map((p) => {
      const stroke = p.filled ? "none" : color;
      const fill = p.filled ? color : "none";
      const width = strokeWidth ?? p.strokeWidth ?? 2;
      return `<path d="${p.d}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" fill="${fill}"/>`;
    })
    .join("");
  return `<svg width="${size}" height="${size}" viewBox="${ICON_VIEWBOX}" fill="none" aria-hidden="true">${paths}</svg>`;
}
