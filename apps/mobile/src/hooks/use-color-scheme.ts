import { resolveTheme } from '@epa/core/theme';
import { useColorScheme as useSystemColorScheme } from 'react-native';

import { useThemePreference } from '@/lib/theme-preference';

/**
 * Thème effectif ('light' | 'dark') : combine la préférence utilisateur
 * (Clair/Sombre/Système) et le thème de l'OS. Ne renvoie jamais null — les
 * consommateurs indexent directement `Colors[...]` sans repli.
 */
export function useColorScheme() {
  const preference = useThemePreference((s) => s.preference);
  const system = useSystemColorScheme();
  // RN 0.86 peut renvoyer 'unspecified' (aucun thème OS résolu) : traité comme
  // absence de valeur → resolveTheme replie sur 'light' en mode « système ».
  return resolveTheme(preference, system === 'unspecified' ? null : system);
}
