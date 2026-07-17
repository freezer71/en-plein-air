import {
  Pressable,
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

const SPRING = { damping: 22, stiffness: 320, mass: 0.5 } as const;

export interface PressableScaleProps extends Omit<PressableProps, 'style'> {
  /** Retour haptique déclenché au press. */
  haptic?: 'selection' | 'success' | 'warning' | 'impact';
  /** Échelle cible au press (0.97 par défaut). */
  scaleTo?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Pressable qui « respire » au toucher — stub de socle (une autre piste livre
 * la version finale) : scale withSpring + baisse d'opacité au press,
 * `useReducedMotion` respecté, `accessibilityRole="button"` par défaut, tout
 * le reste (testID, a11y, disabled, hitSlop, children) transmis tel quel.
 */
export function PressableScale({
  haptic: hapticKind,
  scaleTo = 0.97,
  style,
  onPress,
  onPressIn,
  onPressOut,
  accessibilityRole = 'button',
  ...rest
}: PressableScaleProps) {
  const reduced = useReducedMotion();
  const pressed = useSharedValue(0);

  const animatedStyle = useAnimatedStyle(() => {
    if (reduced) return { transform: [{ scale: 1 }], opacity: 1 };
    const p = pressed.value;
    return {
      transform: [{ scale: 1 - (1 - scaleTo) * p }],
      opacity: 1 - 0.15 * p,
    };
  });

  const runHaptic = () => {
    switch (hapticKind) {
      case 'selection':
        haptic.selection();
        break;
      case 'success':
        haptic.success();
        break;
      case 'warning':
        haptic.warning();
        break;
      case 'impact':
        haptic.impact();
        break;
    }
  };

  return (
    <AnimatedPressable
      accessibilityRole={accessibilityRole}
      style={[style, animatedStyle]}
      onPressIn={(e) => {
        pressed.value = withSpring(1, SPRING);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        pressed.value = withSpring(0, SPRING);
        onPressOut?.(e);
      }}
      onPress={(e) => {
        runHaptic();
        onPress?.(e);
      }}
      {...rest}
    />
  );
}
