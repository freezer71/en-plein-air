/**
 * Learn more about light and dark modes:
 * https://docs.expo.dev/guides/color-schemes/
 */

import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

export function useTheme() {
  // useColorScheme (maison) résout déjà préférence + thème OS en 'light' | 'dark'.
  return Colors[useColorScheme()];
}
