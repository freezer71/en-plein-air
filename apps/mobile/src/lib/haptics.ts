/**
 * Retour haptique *sémantique* : on nomme l'intention (sélection, réussite,
 * alerte, échec, impact) plutôt que le moteur physique, pour que les écrans
 * expriment un sens et non une vibration précise.
 *
 * Vocabulaire :
 *   selection → tic léger : chips, bascules, cochage d'un item ;
 *   success   → notification « réussite » : une action a abouti ;
 *   warning   → notification « alerte » : hors-sentier, tombée de la nuit ;
 *   error     → notification « échec » : une action a échoué ;
 *   impact    → choc franc : actions fortes (défaut « medium »).
 *
 * `expo-haptics` est chargé défensivement (comme le module natif MapLibre dans
 * components/trail-map.tsx) : s'il manque — Expo Go, ou dépendance pas encore
 * installée — tout devient no-op. Chaque appel est « fire-and-forget » : void,
 * promesse ignorée en silence, jamais d'exception remontée à l'appelant.
 */

// Sous-ensemble d'expo-haptics réellement utilisé, typé localement pour ne rien
// importer d'un module possiblement absent (les enums sont des chaînes).
type HapticsModule = {
  selectionAsync(): Promise<void>;
  notificationAsync(type: string): Promise<void>;
  impactAsync(style: string): Promise<void>;
  NotificationFeedbackType: { Success: string; Warning: string; Error: string };
  ImpactFeedbackStyle: { Light: string; Medium: string; Heavy: string };
};

let haptics: HapticsModule | null = null;
try {
  haptics = require('expo-haptics') as HapticsModule;
} catch {
  haptics = null;
}

/** Joue une promesse haptique sans jamais lever ni bloquer le fil d'appel. */
function fire(run: (mod: HapticsModule) => Promise<void>): void {
  if (haptics === null) return;
  try {
    run(haptics).catch(() => {});
  } catch {
    // Moteur haptique indisponible sur l'appareil — on ignore silencieusement.
  }
}

export interface HapticApi {
  selection(): void;
  success(): void;
  warning(): void;
  error(): void;
  impact(weight?: 'light' | 'medium' | 'heavy'): void;
}

export const haptic: HapticApi = {
  selection() {
    fire((mod) => mod.selectionAsync());
  },
  success() {
    fire((mod) => mod.notificationAsync(mod.NotificationFeedbackType.Success));
  },
  warning() {
    fire((mod) => mod.notificationAsync(mod.NotificationFeedbackType.Warning));
  },
  error() {
    fire((mod) => mod.notificationAsync(mod.NotificationFeedbackType.Error));
  },
  impact(weight = 'medium') {
    fire((mod) => {
      const style =
        weight === 'light'
          ? mod.ImpactFeedbackStyle.Light
          : weight === 'heavy'
            ? mod.ImpactFeedbackStyle.Heavy
            : mod.ImpactFeedbackStyle.Medium;
      return mod.impactAsync(style);
    });
  },
};
