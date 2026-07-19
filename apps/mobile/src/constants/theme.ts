/**
 * Design system d'En Plein Air — identité « carte topographique » partagée
 * avec le site web : papier crème, encre vert sapin, rouge du balisage GR.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#1e3a2b',
    textSecondary: '#4c6357',
    background: '#f6f3ea',
    backgroundElement: '#fffdf6',
    backgroundSelected: '#ede8da',
    contour: '#dcd4bf',
    blaze: '#c0331b',
  },
  dark: {
    text: '#e9e6da',
    textSecondary: '#a9b5ac',
    background: '#131a15',
    backgroundElement: '#1b241e',
    backgroundSelected: '#24302a',
    contour: '#2a352d',
    blaze: '#e4593f',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/** Vert sapin d'accent, identique en clair et sombre (boutons « encre »). */
export const INK_SOLID = '#1e3a2b';

/** Texte/icônes sur aplats pleins (INK_SOLID, blaze, échelle d'effort…) —
 * identique en clair et sombre, comme INK_SOLID. */
export const ON_INK = '#ffffff';

export const Fonts = {
  /** Titres et noms de sentiers — la Fraunces éditoriale du site. */
  display: 'Fraunces_600SemiBold',
  sans: 'Archivo_400Regular',
  sansMedium: 'Archivo_500Medium',
  sansSemiBold: 'Archivo_600SemiBold',
  sansBold: 'Archivo_700Bold',
  mono: Platform.select({ ios: 'ui-monospace', default: 'monospace' }),
} as const;

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** Rayons standardisés : cartes 16, champs 12, boutons/pilules 999. */
export const Radii = {
  card: 16,
  field: 12,
  pill: 999,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
