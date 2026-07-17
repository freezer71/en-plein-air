/**
 * Retour haptique — stub de socle (une autre piste livre la version finale).
 * Chargement défensif d'expo-haptics : no-op si le module natif est absent
 * (Expo Go), et toute promesse est avalée pour ne jamais rejeter.
 */
type ImpactWeight = 'light' | 'medium' | 'heavy';

let mod: typeof import('expo-haptics') | null = null;
try {
  mod = require('expo-haptics');
} catch {
  mod = null;
}

function swallow(p: unknown): void {
  void (p as Promise<unknown> | undefined)?.catch?.(() => {});
}

export const haptic = {
  selection(): void {
    if (!mod) return;
    swallow(mod.selectionAsync());
  },
  success(): void {
    if (!mod) return;
    swallow(mod.notificationAsync(mod.NotificationFeedbackType.Success));
  },
  warning(): void {
    if (!mod) return;
    swallow(mod.notificationAsync(mod.NotificationFeedbackType.Warning));
  },
  error(): void {
    if (!mod) return;
    swallow(mod.notificationAsync(mod.NotificationFeedbackType.Error));
  },
  impact(weight: ImpactWeight = 'medium'): void {
    if (!mod) return;
    const style = {
      light: mod.ImpactFeedbackStyle.Light,
      medium: mod.ImpactFeedbackStyle.Medium,
      heavy: mod.ImpactFeedbackStyle.Heavy,
    }[weight];
    swallow(mod.impactAsync(style));
  },
};
