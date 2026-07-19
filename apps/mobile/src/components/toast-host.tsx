import { useEffect } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutDown,
  useReducedMotion,
} from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { BottomTabInset, INK_SOLID, ON_INK, Radii, Spacing } from '@/constants/theme';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/hooks/use-theme';
import { useToasts, type Toast, type ToastKind } from '@/lib/toast';

/**
 * Hôte des toasts : overlay ancré en bas, au-dessus de la barre d'onglets et de
 * tout le reste, qui n'intercepte jamais les touchers (`box-none`). L'accès­
 * ibilité est annoncée à voix haute (VoiceOver/TalkBack) via `announce­
 * ForAccessibility` + `accessibilityLiveRegion`. Entrées/sorties Reanimated,
 * réduites à un simple fondu quand « animations réduites » est activé.
 */
export function ToastHost() {
  const toasts = useToasts();

  return (
    <View style={styles.host} pointerEvents="box-none">
      {toasts.map((toast) => (
        <ToastCard key={toast.id} toast={toast} />
      ))}
    </View>
  );
}

function paletteFor(
  theme: ReturnType<typeof useTheme>,
  kind: ToastKind,
): { bg: string; fg: string; border: string } {
  switch (kind) {
    case 'success':
      // Texte sur aplat plein (encre / blaze) → ON_INK.
      return { bg: INK_SOLID, fg: ON_INK, border: INK_SOLID };
    case 'error':
      return { bg: theme.blaze, fg: ON_INK, border: theme.blaze };
    default:
      return { bg: theme.backgroundElement, fg: theme.text, border: theme.contour };
  }
}

function ToastCard({ toast }: { toast: Toast }) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const { bg, fg, border } = paletteFor(theme, toast.kind);

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(toast.message);
    if (toast.kind === 'success') haptic.success();
    else if (toast.kind === 'error') haptic.error();
  }, [toast.message, toast.kind]);

  const entering = reduceMotion ? FadeIn.duration(160) : FadeInDown.duration(220);
  const exiting = reduceMotion ? FadeOut.duration(120) : FadeOutDown.duration(180);

  return (
    <Animated.View
      entering={entering}
      exiting={exiting}
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={[styles.card, { backgroundColor: bg, borderColor: border }]}>
      <ThemedText type="smallBold" style={{ color: fg }}>
        {toast.message}
      </ThemedText>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    // Ancré juste au-dessus de la barre d'onglets (même repère que la bascule
    // liste/carte de l'Explorer), quel que soit l'écran affiché.
    bottom: BottomTabInset + Spacing.three,
    gap: Spacing.two,
    alignItems: 'stretch',
  },
  card: {
    borderRadius: Radii.field,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 5,
  },
});
