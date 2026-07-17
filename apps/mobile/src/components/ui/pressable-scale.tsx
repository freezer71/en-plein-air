/**
 * STUB DE SOCLE — la vraie implémentation arrive d'une autre piste (même
 * chemin, même signature ; ce fichier sera écrasé à l'intégration).
 *
 * Pressable qui répond au toucher : léger enfoncement (scale) + baisse
 * d'opacité, avec retour haptique optionnel. Respecte « réduire les
 * animations » (pas de scale animé si l'utilisateur l'a demandé).
 */

import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { haptic } from '@/lib/haptics';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type HapticKind = 'selection' | 'success' | 'warning' | 'impact';

export interface PressableScaleProps extends PressableProps {
  /** Retour haptique déclenché à l'enfoncement. */
  haptic?: HapticKind;
  /** Échelle cible à l'appui (défaut 0.97). */
  scaleTo?: number;
  style?: StyleProp<ViewStyle>;
}

function fireHaptic(kind: HapticKind): void {
  if (kind === 'selection') haptic.selection();
  else if (kind === 'success') haptic.success();
  else if (kind === 'warning') haptic.warning();
  else haptic.impact('light');
}

export function PressableScale({
  haptic: hapticKind,
  scaleTo = 0.97,
  style,
  onPressIn,
  onPressOut,
  disabled,
  accessibilityRole,
  ...rest
}: PressableScaleProps) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  return (
    <AnimatedPressable
      accessibilityRole={accessibilityRole ?? 'button'}
      disabled={disabled}
      onPressIn={(e) => {
        if (!disabled) {
          if (hapticKind) fireHaptic(hapticKind);
          if (!reduced) scale.value = withSpring(scaleTo, { damping: 18, stiffness: 260 });
          opacity.value = withTiming(0.85, { duration: 90 });
        }
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (!reduced) scale.value = withSpring(1, { damping: 18, stiffness: 260 });
        opacity.value = withTiming(1, { duration: 120 });
        onPressOut?.(e);
      }}
      style={[animatedStyle, style]}
      {...rest}
    />
  );
}
