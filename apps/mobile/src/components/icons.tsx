import type { ReactNode } from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

/**
 * Jeu d'icônes au trait — stub de socle (une autre piste livre la version
 * finale). ViewBox 24, trait 2, bouts et jointures ronds. Encre vert sapin
 * par défaut, taille 20.
 */
export interface IconProps {
  size?: number;
  color?: string;
}

const DEFAULT_SIZE = 20;
const DEFAULT_COLOR = '#1e3a2b';

function Base({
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

export function TentIcon(props: IconProps) {
  return (
    <Base {...props}>
      <Path d="M12 4 L21 20 H3 Z" />
      <Path d="M8.5 20 L12 12 L15.5 20" />
    </Base>
  );
}

export function PeopleIcon(props: IconProps) {
  return (
    <Base {...props}>
      <Circle cx="9" cy="8" r="3.2" />
      <Path d="M3 20 c0-3.8 2.7-6.3 6-6.3 s6 2.5 6 6.3" />
      <Circle cx="17.5" cy="8.5" r="2.6" />
      <Path d="M15.5 14.2 c2.8 0.2 5 2.6 5 5.8" />
    </Base>
  );
}

export function PhotoIcon(props: IconProps) {
  return (
    <Base {...props}>
      <Rect x="3" y="7.5" width="18" height="12.5" rx="2.5" />
      <Path d="M8.5 7.5 L10 5 H14 L15.5 7.5" />
      <Circle cx="12" cy="13.5" r="3.4" />
    </Base>
  );
}

export function PinIcon(props: IconProps) {
  return (
    <Base {...props}>
      <Path d="M12 21.5 C12 21.5 5.5 14.5 5.5 9.5 A6.5 6.5 0 0 1 18.5 9.5 C18.5 14.5 12 21.5 12 21.5 Z" />
      <Circle cx="12" cy="9.5" r="2.4" />
    </Base>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <Base {...props}>
      <Path d="M4 7 H20" />
      <Path d="M9 7 V4.5 H15 V7" />
      <Path d="M6.5 7 L7.5 20 H16.5 L17.5 7" />
      <Path d="M10 10.5 V16.5" />
      <Path d="M14 10.5 V16.5" />
    </Base>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <Base {...props}>
      <Path d="M6 6 L18 18" />
      <Path d="M18 6 L6 18" />
    </Base>
  );
}

export function WarningIcon(props: IconProps) {
  return (
    <Base {...props}>
      <Path d="M12 3.5 L22 20 H2 Z" />
      <Path d="M12 9 V13.5" />
      <Path d="M12 16.8 L12 17.2" />
    </Base>
  );
}

export function SunsetIcon(props: IconProps) {
  return (
    <Base {...props}>
      <Path d="M4 18 H20" />
      <Path d="M8 18 A4 4 0 0 1 16 18" />
      <Path d="M12 3 V9" />
      <Path d="M9.5 6.5 L12 9 L14.5 6.5" />
    </Base>
  );
}

export function WaterIcon(props: IconProps) {
  return (
    <Base {...props}>
      <Path d="M12 3.5 C12 3.5 5.5 11 5.5 15 A6.5 6.5 0 0 0 18.5 15 C18.5 11 12 3.5 12 3.5 Z" />
    </Base>
  );
}
