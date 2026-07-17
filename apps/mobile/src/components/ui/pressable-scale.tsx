/**
 * STUB DE SOCLE — une autre piste livre la vraie implémentation à ce chemin.
 *
 * Pressable qui « s'enfonce » : léger scale + baisse d'opacité au toucher
 * (Reanimated, ressort), retour haptique optionnel. Respecte la préférence
 * système « réduire les animations ». Transmet toutes les props Pressable.
 */

import { useCallback } from 'react';
import {
  Pressable,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { haptic } from '@/lib/haptics';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type PressableScaleHaptic = 'selection' | 'success' | 'warning' | 'impact';

export type PressableScaleProps = PressableProps & {
  /** Retour haptique déclenché à l'appui (aucun par défaut). */
  haptic?: PressableScaleHaptic;
  /** Facteur d'échelle à l'appui (défaut 0,97). */
  scaleTo?: number;
  style?: StyleProp<ViewStyle>;
};

export function PressableScale({
  haptic: hapticKind,
  scaleTo = 0.97,
  style,
  onPressIn,
  onPressOut,
  onPress,
  accessibilityRole = 'button',
  ...rest
}: PressableScaleProps) {
  const reduceMotion = useReducedMotion();
  const pressed = useSharedValue(0);

  const animatedStyle = useAnimatedStyle(() => {
    if (reduceMotion) return {};
    return {
      transform: [{ scale: 1 - pressed.value * (1 - scaleTo) }],
      opacity: 1 - pressed.value * 0.15,
    };
  });

  const handlePressIn = useCallback(
    (e: GestureResponderEvent) => {
      pressed.value = withSpring(1, { damping: 18, stiffness: 320 });
      onPressIn?.(e);
    },
    [onPressIn, pressed],
  );

  const handlePressOut = useCallback(
    (e: GestureResponderEvent) => {
      pressed.value = withSpring(0, { damping: 18, stiffness: 320 });
      onPressOut?.(e);
    },
    [onPressOut, pressed],
  );

  const handlePress = useCallback(
    (e: GestureResponderEvent) => {
      if (hapticKind) haptic[hapticKind]();
      onPress?.(e);
    },
    [hapticKind, onPress],
  );

  return (
    <AnimatedPressable
      accessibilityRole={accessibilityRole}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onPress={handlePress}
      style={[style, animatedStyle]}
      {...rest}
    />
  );
}
