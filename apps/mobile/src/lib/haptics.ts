/**
 * STUB DE SOCLE — la vraie implémentation arrive d'une autre piste (même
 * chemin, même signature ; ce fichier sera écrasé à l'intégration).
 *
 * Retour haptique centralisé. `expo-haptics` n'est pas installé dans ce
 * worktree : chargement défensif via require, chaque méthode devient un no-op
 * silencieux si le module (ou le matériel) est absent. Ne jamais laisser une
 * erreur haptique interrompre une interaction.
 */

type ImpactWeight = 'light' | 'medium' | 'heavy';

/** Surface minimale d'expo-haptics réellement utilisée (module non typé ici). */
interface HapticsLike {
  selectionAsync: () => Promise<void>;
  notificationAsync: (type: unknown) => Promise<void>;
  impactAsync: (style: unknown) => Promise<void>;
  NotificationFeedbackType: { Success: unknown; Warning: unknown; Error: unknown };
  ImpactFeedbackStyle: { Light: unknown; Medium: unknown; Heavy: unknown };
}

let haptics: HapticsLike | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  haptics = require('expo-haptics') as HapticsLike;
} catch {
  haptics = null;
}

function safe(run: () => void): void {
  try {
    run();
  } catch {
    // Matériel indisponible ou appel rejeté : sans effet, jamais bloquant.
  }
}

export const haptic = {
  /** Changement de sélection (chips, scrub du profil). */
  selection(): void {
    if (haptics) safe(() => void haptics!.selectionAsync());
  },
  /** Succès (action confirmée). */
  success(): void {
    if (haptics) {
      safe(() => void haptics!.notificationAsync(haptics!.NotificationFeedbackType.Success));
    }
  },
  /** Avertissement (suppression, action potentiellement destructrice). */
  warning(): void {
    if (haptics) {
      safe(() => void haptics!.notificationAsync(haptics!.NotificationFeedbackType.Warning));
    }
  },
  /** Erreur. */
  error(): void {
    if (haptics) {
      safe(() => void haptics!.notificationAsync(haptics!.NotificationFeedbackType.Error));
    }
  },
  /** Impact physique (appui appuyé), poids réglable. */
  impact(weight: ImpactWeight = 'light'): void {
    if (!haptics) return;
    const style = {
      light: haptics.ImpactFeedbackStyle.Light,
      medium: haptics.ImpactFeedbackStyle.Medium,
      heavy: haptics.ImpactFeedbackStyle.Heavy,
    }[weight];
    safe(() => void haptics!.impactAsync(style));
  },
};
