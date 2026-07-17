/**
 * STUB DE SOCLE — une autre piste livre le jeu d'icônes complet à ce chemin.
 *
 * Icônes au trait, viewBox 24, contour 2 px à bouts et jointures ronds, sans
 * remplissage. On n'implémente ici que celles consommées par la piste Carte.
 */

import Svg, { Path, Polygon, Circle } from 'react-native-svg';

export interface IconProps {
  size?: number;
  color?: string;
}

const DEFAULT_SIZE = 20;
const DEFAULT_COLOR = '#1e3a2b';

/** Deux sommets — le relief / la montagne. */
export function MountainIcon({ size = DEFAULT_SIZE, color = DEFAULT_COLOR }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M2 20 L8.5 8 L12.5 14.5 L15.5 9 L22 20 Z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** Boussole — orientation de la carte (nord ⇄ direction de marche). */
export function CompassIcon({ size = DEFAULT_SIZE, color = DEFAULT_COLOR }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={2} />
      <Polygon
        points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}
