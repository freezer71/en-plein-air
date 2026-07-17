/**
 * STUB DE SOCLE — une autre piste livre la vraie implémentation à ce chemin.
 *
 * Retours haptiques défensifs : `expo-haptics` peut être absent (Expo Go, ou
 * paquet non installé dans ce worktree). On charge le module dans un try/catch
 * et chaque méthode devient un no-op silencieux s'il manque — jamais de crash.
 */

type HapticsModule = {
  selectionAsync?: () => void;
  notificationAsync?: (type: unknown) => void;
  impactAsync?: (style?: unknown) => void;
  NotificationFeedbackType?: { Success?: unknown; Warning?: unknown; Error?: unknown };
  ImpactFeedbackStyle?: { Light?: unknown; Medium?: unknown; Heavy?: unknown };
};

let expo: HapticsModule | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  expo = require('expo-haptics') as HapticsModule;
} catch {
  expo = null;
}

/** Poids d'un `impact` (défaut « medium »). */
export type ImpactWeight = 'light' | 'medium' | 'heavy';

function impactStyle(weight: ImpactWeight) {
  const styles = expo?.ImpactFeedbackStyle;
  if (weight === 'light') return styles?.Light;
  if (weight === 'heavy') return styles?.Heavy;
  return styles?.Medium;
}

export const haptic = {
  /** Sélection légère (bascule d'un contrôle). */
  selection() {
    try {
      expo?.selectionAsync?.();
    } catch {
      /* no-op */
    }
  },
  success() {
    try {
      expo?.notificationAsync?.(expo?.NotificationFeedbackType?.Success);
    } catch {
      /* no-op */
    }
  },
  warning() {
    try {
      expo?.notificationAsync?.(expo?.NotificationFeedbackType?.Warning);
    } catch {
      /* no-op */
    }
  },
  error() {
    try {
      expo?.notificationAsync?.(expo?.NotificationFeedbackType?.Error);
    } catch {
      /* no-op */
    }
  },
  impact(weight: ImpactWeight = 'medium') {
    try {
      expo?.impactAsync?.(impactStyle(weight));
    } catch {
      /* no-op */
    }
  },
};
