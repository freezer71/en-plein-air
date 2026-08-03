import { type ReactElement } from 'react';
import Svg, { Path } from 'react-native-svg';

import { ICON_VIEWBOX, UI_ICONS, type UiIconName } from '@epa/core';

import { INK_SOLID } from '@/constants/theme';

/**
 * Icônes « esprit carte topo » : traits 2 pt, terminaisons et jointures rondes,
 * dessin minimal à l'encre vert sapin (#1e3a2b par défaut). Pensées pour rester
 * lisibles aussi bien à 14 pt sur une pastille de marqueur qu'à 20-24 pt.
 *
 * Les tracés vivent dans `@epa/core` (UI_ICONS) : le web rend exactement les
 * mêmes. Ce module n'est que le rendu react-native-svg, plus des alias nommés
 * pour les icônes courantes. Aucun emoji dans l'app — on passe toujours par là.
 */
export interface IconProps {
  size?: number;
  color?: string;
}

/** Rendu générique : utile quand le nom vient des données (météo, statuts). */
export function Icon({
  name,
  size = 20,
  color = INK_SOLID,
}: IconProps & { name: UiIconName }): ReactElement {
  return (
    // pointerEvents none : les icônes sont décoratives — sans ça, la racine
    // Svg intercepte le toucher et les boutons icône-seule ne cliquent plus.
    <Svg width={size} height={size} viewBox={ICON_VIEWBOX} fill="none" pointerEvents="none">
      {UI_ICONS[name].paths.map((p, i) => (
        <Path
          key={i}
          d={p.d}
          stroke={p.filled ? 'none' : color}
          strokeWidth={p.strokeWidth ?? 2}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill={p.filled ? color : 'none'}
        />
      ))}
    </Svg>
  );
}

// ── Terrain et points d'intérêt ──────────────────────────────────────────────

/** Tente A : toile triangulaire, mât central, porte ouverte. */
export function TentIcon(props: IconProps): ReactElement {
  return <Icon name="tente" {...props} />;
}

/** Point d'eau : goutte avec un léger reflet. */
export function WaterIcon(props: IconProps): ReactElement {
  return <Icon name="eau" {...props} />;
}

/** Aire de camping officielle : tente + pin, posés sur le sol. */
export function CampIcon(props: IconProps): ReactElement {
  return <Icon name="camp" {...props} />;
}

/** Ravitaillement : miche de pain (dôme grigné). */
export function SupplyIcon(props: IconProps): ReactElement {
  return <Icon name="ravitaillement" {...props} />;
}

/** Pause : tasse fumante avec anse. */
export function RestIcon(props: IconProps): ReactElement {
  return <Icon name="repos" {...props} />;
}

/** Point de vue : demi-soleil se levant derrière une crête. */
export function ViewpointIcon(props: IconProps): ReactElement {
  return <Icon name="point-de-vue" {...props} />;
}

/** Épingle carto : goutte inversée + œilleton. */
export function PinIcon(props: IconProps): ReactElement {
  return <Icon name="epingle" {...props} />;
}

/** Relief : deux sommets, neige sur le plus haut. */
export function MountainIcon(props: IconProps): ReactElement {
  return <Icon name="montagne" {...props} />;
}

/** Sentier : tracé sinueux entre un départ et une arrivée. */
export function TrailIcon(props: IconProps): ReactElement {
  return <Icon name="sentier" {...props} />;
}

/** Coucher de soleil : demi-soleil sur l'horizon et son reflet. */
export function SunsetIcon(props: IconProps): ReactElement {
  return <Icon name="coucher-soleil" {...props} />;
}

/** Milieu naturel sensible : feuille et sa nervure. */
export function LeafIcon(props: IconProps): ReactElement {
  return <Icon name="feuille" {...props} />;
}

// ── Navigation et actions ────────────────────────────────────────────────────

/** Fermer : croix. */
export function CloseIcon(props: IconProps): ReactElement {
  return <Icon name="fermer" {...props} />;
}

/** Validé : coche. */
export function CheckIcon(props: IconProps): ReactElement {
  return <Icon name="coche" {...props} />;
}

/** Poubelle : couvercle, poignée, corps évasé nervuré. */
export function TrashIcon(props: IconProps): ReactElement {
  return <Icon name="poubelle" {...props} />;
}

/** Carte pliée : trois panneaux et leurs plis. */
export function MapIcon(props: IconProps): ReactElement {
  return <Icon name="carte" {...props} />;
}

/** Liste : trois lignes à puces. */
export function ListIcon(props: IconProps): ReactElement {
  return <Icon name="liste" {...props} />;
}

/** Sac à dos : corps, anse, rabat, poche frontale. */
export function BackpackIcon(props: IconProps): ReactElement {
  return <Icon name="sac" {...props} />;
}

/** Boussole : cadran + aiguille losange. */
export function CompassIcon(props: IconProps): ReactElement {
  return <Icon name="boussole" {...props} />;
}

/** Cube isométrique : évoque la vue 3D (distinct de la montagne = relief). */
export function CubeIcon(props: IconProps): ReactElement {
  return <Icon name="cube" {...props} />;
}

/** Plein écran : quatre équerres d'angle. */
export function FullscreenIcon(props: IconProps): ReactElement {
  return <Icon name="plein-ecran" {...props} />;
}

/** Recentrer : réticule de visée sur la position. */
export function TargetIcon(props: IconProps): ReactElement {
  return <Icon name="cible" {...props} />;
}

/** Incrémenter : croix. */
export function PlusIcon(props: IconProps): ReactElement {
  return <Icon name="plus" {...props} />;
}

/** Décrémenter : barre. */
export function MinusIcon(props: IconProps): ReactElement {
  return <Icon name="moins" {...props} />;
}

/** Retour : flèche vers la gauche. */
export function ArrowLeftIcon(props: IconProps): ReactElement {
  return <Icon name="fleche-gauche" {...props} />;
}

/** Suite : flèche vers la droite. */
export function ArrowRightIcon(props: IconProps): ReactElement {
  return <Icon name="fleche-droite" {...props} />;
}

/** Descendre : flèche vers le bas. */
export function ArrowDownIcon(props: IconProps): ReactElement {
  return <Icon name="fleche-bas" {...props} />;
}

/** Lien sortant : cadre échancré et flèche vers le coin haut droit. */
export function ExternalLinkIcon(props: IconProps): ReactElement {
  return <Icon name="lien-externe" {...props} />;
}

/** Cap : flèche de navigation pleine (position et orientation). */
export function NavigationIcon(props: IconProps): ReactElement {
  return <Icon name="navigation" {...props} />;
}

/** Grille d'actions du guidage : quatre tuiles carrées. */
export function GridIcon(props: IconProps): ReactElement {
  return <Icon name="grille" {...props} />;
}

/** Écran nuit : croissant de lune. */
export function MoonIcon(props: IconProps): ReactElement {
  return <Icon name="lune" {...props} />;
}

/** Fond de carte : pile de trois couches rhombiques. */
export function LayersIcon(props: IconProps): ReactElement {
  return <Icon name="couches" {...props} />;
}

// ── États et statuts ─────────────────────────────────────────────────────────

/** Alerte : triangle + point d'exclamation. */
export function WarningIcon(props: IconProps): ReactElement {
  return <Icon name="alerte" {...props} />;
}

/** Interdit : disque barré. */
export function ForbiddenIcon(props: IconProps): ReactElement {
  return <Icon name="interdit" {...props} />;
}

/** Information : disque, hampe et point. */
export function InfoIcon(props: IconProps): ReactElement {
  return <Icon name="info" {...props} />;
}

/** Arrivée : fanion à damier sur son mât. */
export function FinishIcon(props: IconProps): ReactElement {
  return <Icon name="arrivee" {...props} />;
}

/** Privé : cadenas fermé. */
export function LockIcon(props: IconProps): ReactElement {
  return <Icon name="cadenas" {...props} />;
}

/** Publié : globe, méridiens et parallèles. */
export function GlobeIcon(props: IconProps): ReactElement {
  return <Icon name="globe" {...props} />;
}

/** Favori actif : étoile pleine. */
export function StarIcon(props: IconProps): ReactElement {
  return <Icon name="etoile" {...props} />;
}

/** Favori inactif : étoile en contour. */
export function StarOutlineIcon(props: IconProps): ReactElement {
  return <Icon name="etoile-contour" {...props} />;
}

/** Signal / hors-ligne : antenne émettant des ondes. */
export function SatelliteIcon(props: IconProps): ReactElement {
  return <Icon name="satellite" {...props} />;
}

/** Groupe : deux silhouettes. */
export function PeopleIcon(props: IconProps): ReactElement {
  return <Icon name="groupe" {...props} />;
}

/** Photo : appareil, viseur, objectif. */
export function PhotoIcon(props: IconProps): ReactElement {
  return <Icon name="photo" {...props} />;
}

/** Œil visible : amande + pupille. */
export function EyeIcon(props: IconProps): ReactElement {
  return <Icon name="oeil" {...props} />;
}

/** Œil masqué : amande + pupille barrées. */
export function EyeOffIcon(props: IconProps): ReactElement {
  return <Icon name="oeil-barre" {...props} />;
}
