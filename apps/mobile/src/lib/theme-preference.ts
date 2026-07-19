import { isThemePreference, type ThemePreference } from '@epa/core/theme';
import * as SecureStore from 'expo-secure-store';
import { Appearance, Platform } from 'react-native';
import { create } from 'zustand';

/**
 * Préférence de thème (Clair/Sombre/Système), persistée et appliquée
 * nativement. Pattern zustand des autres stores de session (map-styles,
 * auth/session) : état en mémoire + persistance best-effort.
 *
 * Stockage : trousseau (expo-secure-store) sur natif — déjà dans le build —,
 * localStorage sur web. Aucune dépendance native nouvelle.
 */

const STORAGE_KEY = 'epa.themePreference';

/** Lecture du stockage plateforme, best-effort (jamais bloquante). */
async function readStored(): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return globalThis.localStorage?.getItem(STORAGE_KEY) ?? null;
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(STORAGE_KEY);
}

/** Écriture du stockage plateforme, fire-and-forget. */
function writeStored(value: string): void {
  if (Platform.OS === 'web') {
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, value);
    } catch {
      // Ignoré : la bascule visuelle a déjà eu lieu, la persistance est un bonus.
    }
    return;
  }
  void SecureStore.setItemAsync(STORAGE_KEY, value).catch(() => {
    // Ignoré : idem, ne jamais faire échouer la bascule sur une panne de stockage.
  });
}

/**
 * Applique l'override natif iOS/Android. À NE JAMAIS appeler pendant un rendu.
 * En RN 0.86, `Appearance.setColorScheme(x)` pose nativement
 * `overrideUserInterfaceStyle` sur toutes les fenêtres : clavier, `Alert.alert`
 * et les matériaux des NativeTabs suivent. `'unspecified'` (mode « système »)
 * rend la main à l'OS — c'est la valeur typée par RN 0.86 (le `null` historique
 * n'est plus dans le type `ColorSchemeName`).
 */
function applyNativeOverride(pref: ThemePreference): void {
  if (Platform.OS !== 'web') {
    Appearance.setColorScheme(pref === 'system' ? 'unspecified' : pref);
  }
}

interface ThemePreferenceState {
  preference: ThemePreference;
  /** Vrai une fois le stockage relu au démarrage (gate anti-flash du splash). */
  hydrated: boolean;
  hydrate: () => Promise<void>;
  setPreference: (pref: ThemePreference) => void;
}

export const useThemePreference = create<ThemePreferenceState>((set) => ({
  preference: 'system',
  hydrated: false,

  hydrate: async () => {
    let stored: string | null = null;
    try {
      stored = await readStored();
    } catch {
      // Stockage indisponible : on démarre en « système », sans bloquer.
    }
    const preference = isThemePreference(stored) ? stored : 'system';
    applyNativeOverride(preference);
    set({ preference, hydrated: true });
  },

  setPreference: (pref) => {
    // 1) bascule instantanée de l'UI (état zustand synchrone) ;
    set({ preference: pref });
    // 2) override natif (clavier, Alert, onglets) ;
    applyNativeOverride(pref);
    // 3) persistance best-effort, sans attendre.
    writeStored(pref);
  },
}));
