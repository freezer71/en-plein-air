import { resolveTheme } from '@epa/core/theme';
import { useEffect, useState } from 'react';
import { useColorScheme as useRNColorScheme } from 'react-native';

import { useThemePreference } from '@/lib/theme-preference';

/**
 * Variante web : le rendu statique impose de recalculer le thème côté client
 * après hydratation. Avant hydratation React, on force 'light' (identique au
 * SSR pour éviter un mismatch), puis on résout préférence + thème OS.
 */
export function useColorScheme() {
  const [hasHydrated, setHasHydrated] = useState(false);

  useEffect(() => {
    // Bascule volontaire après hydratation (rendu statique web).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHasHydrated(true);
  }, []);

  const preference = useThemePreference((s) => s.preference);
  const system = useRNColorScheme();

  if (hasHydrated) {
    return resolveTheme(preference, system === 'unspecified' ? null : system);
  }

  return 'light' as const;
}
