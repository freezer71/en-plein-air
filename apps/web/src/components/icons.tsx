import { ICON_VIEWBOX, UI_ICONS, type UiIconName } from "@epa/core";

/**
 * Icônes de l'interface web — mêmes tracés que le mobile, servis par le
 * registre partagé `UI_ICONS` de `@epa/core` (facture « carte topo » : viewBox
 * 24×24, trait 2, jointures rondes).
 *
 * Le trait suit `currentColor` : la couleur vient de la classe Tailwind du
 * parent, donc le thème sombre est géré sans effort. Aucun emoji dans l'app —
 * tout pictogramme passe par ici.
 *
 * Pour les marqueurs MapLibre et les infobulles (HTML injecté, pas de rendu
 * React), utiliser `iconSvgMarkup` de `@epa/core`.
 */
export interface IconProps {
  /** Côté du carré, en px (défaut 20). */
  size?: number;
  className?: string;
  strokeWidth?: number;
}

/** Rendu générique : utile quand le nom vient des données (météo, statuts). */
export function Icon({
  name,
  size = 20,
  className,
  strokeWidth,
}: IconProps & { name: UiIconName }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={ICON_VIEWBOX}
      fill="none"
      aria-hidden="true"
      className={className}>
      {UI_ICONS[name].paths.map((p, i) => (
        <path
          key={i}
          d={p.d}
          stroke={p.filled ? "none" : "currentColor"}
          strokeWidth={strokeWidth ?? p.strokeWidth ?? 2}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill={p.filled ? "currentColor" : "none"}
        />
      ))}
    </svg>
  );
}

/**
 * Tracés nus, sans `<svg>` englobant : à placer dans un `<g transform=…>` d'un
 * SVG hôte (repères du profil altimétrique). Le cadre reste 24×24, donc
 * l'échelle voulue est `taille / 24`.
 */
export function IconGlyph({
  name,
  strokeWidth,
}: {
  name: UiIconName;
  strokeWidth?: number;
}) {
  return (
    <>
      {UI_ICONS[name].paths.map((p, i) => (
        <path
          key={i}
          d={p.d}
          stroke={p.filled ? "none" : "currentColor"}
          strokeWidth={strokeWidth ?? p.strokeWidth ?? 2}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill={p.filled ? "currentColor" : "none"}
        />
      ))}
    </>
  );
}

// ── Terrain et points d'intérêt ──────────────────────────────────────────────

/** Tente A : toile triangulaire, mât central, porte ouverte. */
export function TentIcon(props: IconProps) {
  return <Icon name="tente" {...props} />;
}

/** Point d'eau : goutte avec un léger reflet. */
export function WaterIcon(props: IconProps) {
  return <Icon name="eau" {...props} />;
}

/** Aire de camping officielle : tente + pin, posés sur le sol. */
export function CampIcon(props: IconProps) {
  return <Icon name="camp" {...props} />;
}

/** Ravitaillement : miche de pain (dôme grigné). */
export function SupplyIcon(props: IconProps) {
  return <Icon name="ravitaillement" {...props} />;
}

/** Pause : tasse fumante avec anse. */
export function RestIcon(props: IconProps) {
  return <Icon name="repos" {...props} />;
}

/** Point de vue : demi-soleil se levant derrière une crête. */
export function ViewpointIcon(props: IconProps) {
  return <Icon name="point-de-vue" {...props} />;
}

/** Épingle carto : goutte inversée + œilleton. */
export function PinIcon(props: IconProps) {
  return <Icon name="epingle" {...props} />;
}

/** Relief : deux sommets, neige sur le plus haut. */
export function MountainIcon(props: IconProps) {
  return <Icon name="montagne" {...props} />;
}

/** Sentier : tracé sinueux entre un départ et une arrivée. */
export function TrailIcon(props: IconProps) {
  return <Icon name="sentier" {...props} />;
}

/** Coucher de soleil : demi-soleil sur l'horizon et son reflet. */
export function SunsetIcon(props: IconProps) {
  return <Icon name="coucher-soleil" {...props} />;
}

/** Milieu naturel sensible : feuille et sa nervure. */
export function LeafIcon(props: IconProps) {
  return <Icon name="feuille" {...props} />;
}

// ── Navigation et actions ────────────────────────────────────────────────────

/** Fermer : croix. */
export function CloseIcon(props: IconProps) {
  return <Icon name="fermer" {...props} />;
}

/** Validé : coche. */
export function CheckIcon(props: IconProps) {
  return <Icon name="coche" {...props} />;
}

/** Poubelle : couvercle, poignée, corps évasé nervuré. */
export function TrashIcon(props: IconProps) {
  return <Icon name="poubelle" {...props} />;
}

/** Carte pliée : trois panneaux et leurs plis. */
export function MapIcon(props: IconProps) {
  return <Icon name="carte" {...props} />;
}

/** Liste : trois lignes à puces. */
export function ListIcon(props: IconProps) {
  return <Icon name="liste" {...props} />;
}

/** Sac à dos : corps, anse, rabat, poche frontale. */
export function BackpackIcon(props: IconProps) {
  return <Icon name="sac" {...props} />;
}

/** Boussole : cadran + aiguille losange. */
export function CompassIcon(props: IconProps) {
  return <Icon name="boussole" {...props} />;
}

/** Cube isométrique : évoque la vue 3D (distinct de la montagne = relief). */
export function CubeIcon(props: IconProps) {
  return <Icon name="cube" {...props} />;
}

/** Plein écran : quatre équerres d'angle. */
export function FullscreenIcon(props: IconProps) {
  return <Icon name="plein-ecran" {...props} />;
}

/** Recentrer : réticule de visée sur la position. */
export function TargetIcon(props: IconProps) {
  return <Icon name="cible" {...props} />;
}

/** Incrémenter : croix. */
export function PlusIcon(props: IconProps) {
  return <Icon name="plus" {...props} />;
}

/** Décrémenter : barre. */
export function MinusIcon(props: IconProps) {
  return <Icon name="moins" {...props} />;
}

/** Retour : flèche vers la gauche. */
export function ArrowLeftIcon(props: IconProps) {
  return <Icon name="fleche-gauche" {...props} />;
}

/** Suite : flèche vers la droite. */
export function ArrowRightIcon(props: IconProps) {
  return <Icon name="fleche-droite" {...props} />;
}

/** Descendre : flèche vers le bas. */
export function ArrowDownIcon(props: IconProps) {
  return <Icon name="fleche-bas" {...props} />;
}

/** Lien sortant : cadre échancré et flèche vers le coin haut droit. */
export function ExternalLinkIcon(props: IconProps) {
  return <Icon name="lien-externe" {...props} />;
}

/** Téléchargement : flèche descendante posée sur un socle. */
export function DownloadIcon(props: IconProps) {
  return <Icon name="telechargement" {...props} />;
}

/** Imprimante : corps échancré, feuille entrante et feuille sortante. */
export function PrinterIcon(props: IconProps) {
  return <Icon name="imprimante" {...props} />;
}

/** Document : feuille au coin plié et deux lignes de texte. */
export function DocumentIcon(props: IconProps) {
  return <Icon name="document" {...props} />;
}

/** Cap : flèche de navigation pleine (position et orientation). */
export function NavigationIcon(props: IconProps) {
  return <Icon name="navigation" {...props} />;
}

// ── États et statuts ─────────────────────────────────────────────────────────

/** Alerte : triangle + point d'exclamation. */
export function WarningIcon(props: IconProps) {
  return <Icon name="alerte" {...props} />;
}

/** Interdit : disque barré. */
export function ForbiddenIcon(props: IconProps) {
  return <Icon name="interdit" {...props} />;
}

/** Information : disque, hampe et point. */
export function InfoIcon(props: IconProps) {
  return <Icon name="info" {...props} />;
}

/** Arrivée : fanion à damier sur son mât. */
export function FinishIcon(props: IconProps) {
  return <Icon name="arrivee" {...props} />;
}

/** Privé : cadenas fermé. */
export function LockIcon(props: IconProps) {
  return <Icon name="cadenas" {...props} />;
}

/** Publié : globe, méridiens et parallèles. */
export function GlobeIcon(props: IconProps) {
  return <Icon name="globe" {...props} />;
}

/** Favori actif : étoile pleine. */
export function StarIcon(props: IconProps) {
  return <Icon name="etoile" {...props} />;
}

/** Favori inactif : étoile en contour. */
export function StarOutlineIcon(props: IconProps) {
  return <Icon name="etoile-contour" {...props} />;
}

/** Signal / hors-ligne : antenne émettant des ondes. */
export function SatelliteIcon(props: IconProps) {
  return <Icon name="satellite" {...props} />;
}

/** Groupe : deux silhouettes. */
export function PeopleIcon(props: IconProps) {
  return <Icon name="groupe" {...props} />;
}

/** Photo : appareil, viseur, objectif. */
export function PhotoIcon(props: IconProps) {
  return <Icon name="photo" {...props} />;
}

/** Œil visible : amande + pupille. */
export function EyeIcon(props: IconProps) {
  return <Icon name="oeil" {...props} />;
}

/** Œil masqué : amande + pupille barrées. */
export function EyeOffIcon(props: IconProps) {
  return <Icon name="oeil-barre" {...props} />;
}

/** Grille : vue d'ensemble en cases. */
export function GridIcon(props: IconProps) {
  return <Icon name="grille" {...props} />;
}
