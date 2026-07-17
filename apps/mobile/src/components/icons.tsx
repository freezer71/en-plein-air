/**
 * STUB DE SOCLE — la vraie implémentation arrive d'une autre piste (même
 * chemin, mêmes noms/signatures ; ce fichier sera écrasé à l'intégration).
 *
 * Jeu d'icônes vectorielles au trait (react-native-svg) : viewBox 24, trait 2,
 * bouts et jointures ronds. Remplacent les emojis des checkpoints, POI et
 * marqueurs de la fiche. Ne sont implémentées que les icônes réellement
 * utilisées par la piste FICHE.
 */

import type { ReactNode } from 'react';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

export interface IconProps {
  size?: number;
  color?: string;
}

const DEFAULT_SIZE = 20;
const DEFAULT_COLOR = '#1e3a2b';

function Icon({
  size = DEFAULT_SIZE,
  color = DEFAULT_COLOR,
  children,
}: IconProps & { children: ReactNode }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round">
      {children}
    </Svg>
  );
}

/** Tente — bivouac / emplacement suggéré. */
export function TentIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <Path d="M12 4 3 19h18L12 4Z" />
      <Line x1={12} y1={4} x2={12} y2={19} />
    </Icon>
  );
}

/** Goutte — point d'eau. */
export function WaterIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <Path d="M12 3.5c3 3.5 5 6 5 9a5 5 0 0 1-10 0c0-3 2-5.5 5-9Z" />
    </Icon>
  );
}

/** Emplacement de camping OSM — deux tentes stylisées. */
export function CampIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <Path d="M9 4 2 19h14L9 4Z" />
      <Path d="M15 8l6 11" />
      <Line x1={9} y1={4} x2={9} y2={19} />
    </Icon>
  );
}

/** Ravitaillement — sac de provisions. */
export function SupplyIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <Path d="M6 8h12l-1 11a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1L6 8Z" />
      <Path d="M9 8V6a3 3 0 0 1 6 0v2" />
    </Icon>
  );
}

/** Repos — croissant de lune (pause / nuit). */
export function RestIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <Path d="M20 14.5A7.5 7.5 0 0 1 9.5 4a7.5 7.5 0 1 0 10.5 10.5Z" />
    </Icon>
  );
}

/** Point de vue — montagnes. */
export function ViewpointIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <Path d="M3 19 9 8l4 6 2-3 6 8H3Z" />
    </Icon>
  );
}

/** Épingle générique — checkpoint « autre ». */
export function PinIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <Path d="M12 21s6-5.5 6-10a6 6 0 1 0-12 0c0 4.5 6 10 6 10Z" />
      <Circle cx={12} cy={11} r={2.2} />
    </Icon>
  );
}

/** Corbeille — suppression. */
export function TrashIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <Line x1={4} y1={7} x2={20} y2={7} />
      <Path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
      <Path d="M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12" />
      <Line x1={10} y1={11} x2={10} y2={17} />
      <Line x1={14} y1={11} x2={14} y2={17} />
    </Icon>
  );
}

/** Triangle d'avertissement. */
export function WarningIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <Path d="M12 4 2.5 20h19L12 4Z" />
      <Line x1={12} y1={10} x2={12} y2={14} />
      <Line x1={12} y1={17} x2={12} y2={17} />
    </Icon>
  );
}

/** Satellite / absence de réseau — donnée hors-ligne. */
export function SatelliteIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <Path d="M5 13l-2 2 4 4 2-2" />
      <Path d="M9 9 7 7l4-4 2 2" />
      <Line x1={7} y1={7} x2={13} y2={13} />
      <Path d="M13 17a4 4 0 0 0 4-4" />
      <Path d="M14 21a8 8 0 0 0 8-8" />
    </Icon>
  );
}

/** Carte pliée — téléchargement de tuiles hors-ligne. */
export function MapIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <Rect x={3} y={5} width={18} height={14} rx={1.5} />
      <Line x1={9} y1={5} x2={9} y2={19} />
      <Line x1={15} y1={5} x2={15} y2={19} />
    </Icon>
  );
}
