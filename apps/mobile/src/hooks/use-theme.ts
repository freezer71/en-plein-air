/**
 * Learn more about light and dark modes:
 * https://docs.expo.dev/guides/color-schemes/
 */

import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

export function useTheme() {
  const scheme = useColorScheme();
  // useColorScheme (RN) renvoie 'light' | 'dark' | null : replier le null (et
  // tout hors 'dark') sur le thème clair.
  const theme = scheme === 'dark' ? 'dark' : 'light';

  return Colors[theme];
}
