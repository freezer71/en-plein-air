import { type ReactElement, type ReactNode } from 'react';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { INK_SOLID } from '@/constants/theme';

/**
 * Icônes « esprit carte topo » : traits 2 pt, terminaisons et jointures rondes,
 * dessin minimal à l'encre vert sapin (#1e3a2b par défaut). Pensées pour rester
 * lisibles aussi bien à 14 pt sur une pastille de marqueur qu'à 20-24 pt.
 * Même facture que les SVG maison (gr-blaze, checklist-icon).
 */
export interface IconProps {
  size?: number;
  color?: string;
}

/** Socle commun : viewBox 24, trait rond hérité par tous les tracés enfants. */
function IconBase({
  size = 20,
  color = INK_SOLID,
  children,
}: IconProps & { children: ReactNode }): ReactElement {
  return (
    // pointerEvents none : les icônes sont décoratives — sans ça, la racine
    // Svg intercepte le toucher et les boutons icône-seule ne cliquent plus.
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" pointerEvents="none">
      <G
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none">
        {children}
      </G>
    </Svg>
  );
}

/** Tente A : toile triangulaire, mât central, porte ouverte. */
export function TentIcon(props: IconProps): ReactElement {
  return (
    <IconBase {...props}>
      <Path d="M12 4 L3 20 L21 20 Z" />
      <Path d="M12 4 L12 20" />
      <Path d="M9 20 L12 14 L15 20" />
    </IconBase>
  );
}

/** Point d'eau : goutte avec un léger reflet. */
export function WaterIcon(props: IconProps): ReactElement {
  return (
    <IconBase {...props}>
      <Path d="M12 3 C9 7 5.5 11.5 5.5 15 A6.5 6.5 0 0 1 18.5 15 C18.5 11.5 15 7 12 3 Z" />
      <Path d="M8.6 15.4 A3 3 0 0 0 11 18" />
    </IconBase>
  );
}

/** Aire de camping officielle : tente + pin, posés sur le sol. */
export function CampIcon(props: IconProps): ReactElement {
  return (
    <IconBase {...props}>
      <Path d="M3 20 L21 20" />
      <Path d="M7 9 L3.5 20 L10.5 20 Z" />
      <Path d="M7 9 L7 20" />
      <Path d="M17 7 L13.5 15 L20.5 15 Z" />
      <Path d="M17 15 L17 20" />
    </IconBase>
  );
}

/** Ravitaillement : miche de pain (dôme grigné). */
export function SupplyIcon(props: IconProps): ReactElement {
  return (
    <IconBase {...props}>
      <Path d="M3.5 15 C3.5 10 7 8 12 8 C17 8 20.5 10 20.5 15 Z" />
      <Path d="M8 10 L6.5 14" />
      <Path d="M12 9.2 L10.5 14" />
      <Path d="M16 10 L14.5 14" />
    </IconBase>
  );
}

/** Pause : tasse fumante avec anse. */
export function RestIcon(props: IconProps): ReactElement {
  return (
    <IconBase {...props}>
      <Path d="M6.5 9 L16.5 9 L15 19 A1.2 1.2 0 0 1 13.8 20 L9.2 20 A1.2 1.2 0 0 1 8 19 Z" />
      <Path d="M16.5 11 C19 11 19 16 16.5 16" />
      <Path d="M9.5 3 C10.3 4 8.7 5 9.5 6.2" />
      <Path d="M13 3 C13.8 4 12.2 5 13 6.2" />
    </IconBase>
  );
}

/** Point de vue : demi-soleil se levant derrière une crête. */
export function ViewpointIcon(props: IconProps): ReactElement {
  return (
    <IconBase {...props}>
      <Path d="M7 18 A5 5 0 0 1 17 18" />
      <Path d="M12 6 L12 9" />
      <Path d="M4.5 11 L6.3 12.4" />
      <Path d="M19.5 11 L17.7 12.4" />
      <Path d="M2 18 L9 18 L12 15 L15 18 L22 18" />
    </IconBase>
  );
}

/** Épingle carto : goutte inversée + œilleton. */
export function PinIcon(props: IconProps): ReactElement {
  return (
    <IconBase {...props}>
      <Path d="M12 21 C11.2 18.5 6 13.2 6 9 A6 6 0 0 1 18 9 C18 13.2 12.8 18.5 12 21 Z" />
      <Circle cx={12} cy={9} r={2.5} />
    </IconBase>
  );
}

/** Poubelle : couvercle, poignée, corps évasé nervuré. */
export function TrashIcon(props: IconProps): ReactElement {
  return (
    <IconBase {...props}>
      <Path d="M4 7 L20 7" />
      <Path d="M10 7 L10 4 L14 4 L14 7" />
      <Path d="M6 7 L7 20 A1 1 0 0 0 8 21 L16 21 A1 1 0 0 0 17 20 L18 7" />
      <Path d="M10 11 L10.5 17" />
      <Path d="M14 11 L13.5 17" />
    </IconBase>
  );
}

/** Fermer : croix. */
export function CloseIcon(props: IconProps): ReactElement {
  return (
    <IconBase {...props}>
      <Path d="M6 6 L18 18" />
      <Path d="M6 18 L18 6" />
    </IconBase>
  );
}

/** Alerte : triangle + point d'exclamation. */
export function WarningIcon({ color = INK_SOLID, ...props }: IconProps): ReactElement {
  return (
    <IconBase color={color} {...props}>
      <Path d="M12 3.5 L21.5 20 L2.5 20 Z" />
      <Path d="M12 10 L12 14.5" />
      <Circle cx={12} cy={17.5} r={1} fill={color} stroke="none" />
    </IconBase>
  );
}

/** Arrivée : fanion à damier sur son mât. */
export function FinishIcon({ color = INK_SOLID, ...props }: IconProps): ReactElement {
  return (
    <IconBase color={color} {...props}>
      <Path d="M6 3 L6 21" />
      <Path d="M6 4 L18 4 L18 12 L6 12 Z" />
      <Rect x={6} y={4} width={4} height={4} fill={color} stroke="none" />
      <Rect x={14} y={4} width={4} height={4} fill={color} stroke="none" />
      <Rect x={10} y={8} width={4} height={4} fill={color} stroke="none" />
    </IconBase>
  );
}

/** Coucher de soleil : demi-soleil sur l'horizon et son reflet. */
export function SunsetIcon(props: IconProps): ReactElement {
  return (
    <IconBase {...props}>
      <Path d="M7.5 18 A4.5 4.5 0 0 1 16.5 18" />
      <Path d="M3 18 L21 18" />
      <Path d="M12 6.5 L12 9" />
      <Path d="M5.5 11.5 L7 12.8" />
      <Path d="M18.5 11.5 L17 12.8" />
      <Path d="M3.5 15 L5.5 15" />
      <Path d="M20.5 15 L18.5 15" />
      <Path d="M8 21 L16 21" />
    </IconBase>
  );
}

/** Sac à dos : corps, anse, rabat, poche frontale. */
export function BackpackIcon(props: IconProps): ReactElement {
  return (
    <IconBase {...props}>
      <Path d="M6 9 C6 5.5 8.5 4 12 4 C15.5 4 18 5.5 18 9 L18 20 A1.5 1.5 0 0 1 16.5 21.5 L7.5 21.5 A1.5 1.5 0 0 1 6 20 Z" />
      <Path d="M9.5 4.3 C9.5 2 14.5 2 14.5 4.3" />
      <Path d="M6 12.5 C9 14 15 14 18 12.5" />
      <Path d="M9 15.5 L15 15.5 L15 20 L9 20" />
    </IconBase>
  );
}

/** Carte pliée : trois panneaux et leurs plis. */
export function MapIcon(props: IconProps): ReactElement {
  return (
    <IconBase {...props}>
      <Path d="M9 4 L3 6 L3 20 L9 18 L15 20 L21 18 L21 4 L15 6 Z" />
      <Path d="M9 4 L9 18" />
      <Path d="M15 6 L15 20" />
    </IconBase>
  );
}

/** Liste : trois lignes à puces. */
export function ListIcon({ color = INK_SOLID, ...props }: IconProps): ReactElement {
  return (
    <IconBase color={color} {...props}>
      <Path d="M8 6 L20 6" />
      <Path d="M8 12 L20 12" />
      <Path d="M8 18 L20 18" />
      <Circle cx={4} cy={6} r={1.2} fill={color} stroke="none" />
      <Circle cx={4} cy={12} r={1.2} fill={color} stroke="none" />
      <Circle cx={4} cy={18} r={1.2} fill={color} stroke="none" />
    </IconBase>
  );
}

/** Signal / hors-ligne : antenne émettant des ondes. */
export function SatelliteIcon({ color = INK_SOLID, ...props }: IconProps): ReactElement {
  return (
    <IconBase color={color} {...props}>
      <Path d="M12 20 L12 11" />
      <Path d="M8.5 20 L15.5 20" />
      <Circle cx={12} cy={9.5} r={1.5} fill={color} stroke="none" />
      <Path d="M9.3 7.6 A3 3 0 0 0 9.3 11.4" />
      <Path d="M14.7 7.6 A3 3 0 0 1 14.7 11.4" />
      <Path d="M7.4 6 A5 5 0 0 0 7.4 13" />
      <Path d="M16.6 6 A5 5 0 0 1 16.6 13" />
    </IconBase>
  );
}

/** Groupe : deux silhouettes. */
export function PeopleIcon(props: IconProps): ReactElement {
  return (
    <IconBase {...props}>
      <Circle cx={9} cy={8} r={3} />
      <Path d="M3.5 20 C3.5 15.5 5.8 13.5 9 13.5 C12.2 13.5 14.5 15.5 14.5 20" />
      <Circle cx={16.5} cy={8.5} r={2.5} />
      <Path d="M15.5 13.7 C18.8 13.4 20.5 15.5 20.5 20" />
    </IconBase>
  );
}

/** Photo : appareil, viseur, objectif. */
export function PhotoIcon(props: IconProps): ReactElement {
  return (
    <IconBase {...props}>
      <Path d="M4 8.5 L20 8.5 A1.5 1.5 0 0 1 21.5 10 L21.5 18 A1.5 1.5 0 0 1 20 19.5 L4 19.5 A1.5 1.5 0 0 1 2.5 18 L2.5 10 A1.5 1.5 0 0 1 4 8.5 Z" />
      <Path d="M8 8.5 L9.2 5.8 L14.8 5.8 L16 8.5" />
      <Circle cx={12} cy={14} r={3.3} />
    </IconBase>
  );
}

/** Œil visible : amande + pupille. */
export function EyeIcon(props: IconProps): ReactElement {
  return (
    <IconBase {...props}>
      <Path d="M2 12 C5.5 6.5 8.8 5 12 5 C15.2 5 18.5 6.5 22 12 C18.5 17.5 15.2 19 12 19 C8.8 19 5.5 17.5 2 12 Z" />
      <Circle cx={12} cy={12} r={3} />
    </IconBase>
  );
}

/** Œil masqué : amande + pupille barrées. */
export function EyeOffIcon(props: IconProps): ReactElement {
  return (
    <IconBase {...props}>
      <Path d="M2 12 C5.5 6.5 8.8 5 12 5 C15.2 5 18.5 6.5 22 12 C18.5 17.5 15.2 19 12 19 C8.8 19 5.5 17.5 2 12 Z" />
      <Circle cx={12} cy={12} r={3} />
      <Path d="M4 4 L20 20" />
    </IconBase>
  );
}

/** Relief : deux sommets, neige sur le plus haut. */
export function MountainIcon(props: IconProps): ReactElement {
  return (
    <IconBase {...props}>
      <Path d="M2 20 L9 7 L13.5 14 L16.5 9.5 L22 20 Z" />
      <Path d="M6.9 10.1 L9 7 L11.1 10.1" />
    </IconBase>
  );
}

/** Cube isométrique : évoque la vue 3D (distinct de la montagne = relief). */
export function CubeIcon(props: IconProps): ReactElement {
  return (
    <IconBase {...props}>
      <Path d="M12 2.5 L20.5 7 L20.5 17 L12 21.5 L3.5 17 L3.5 7 Z" />
      <Path d="M12 21.5 L12 11.5" />
      <Path d="M12 11.5 L20.5 7" />
      <Path d="M12 11.5 L3.5 7" />
    </IconBase>
  );
}

/** Boussole : cadran + aiguille losange. */
export function CompassIcon({ color = INK_SOLID, ...props }: IconProps): ReactElement {
  return (
    <IconBase color={color} {...props}>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M16.24 7.76 L14.12 14.12 L7.76 16.24 L9.88 9.88 Z" />
      <Circle cx={12} cy={12} r={1} fill={color} stroke="none" />
    </IconBase>
  );
}
