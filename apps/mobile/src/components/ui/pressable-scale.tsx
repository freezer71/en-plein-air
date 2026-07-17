import { type ReactElement } from 'react';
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
  withTiming,
} from 'react-native-reanimated';

import { haptic as hapticEngine } from '@/lib/haptics';

export interface PressableScaleProps extends PressableProps {
  /** Retour haptique joué à l'appui, avant le onPress fourni. */
  haptic?: 'selection' | 'success' | 'warning' | 'impact';
  /** Échelle atteinte à l'enfoncement — défaut 0.97. */
  scaleTo?: number;
  /**
   * Style appliqué au Pressable animé lui-même : les positionnements absolus
   * des consommateurs (pilules de carte…) restent effectifs — un conteneur
   * interne les rendrait inertes (frame nulle du parent).
   */
  style?: StyleProp<ViewStyle>;
}

// Ressort vif : enfoncement perçu en ~150 ms, sans rebond mou.
const SPRING = { stiffness: 320, damping: 26, mass: 0.6 } as const;
const PRESSED_OPACITY = 0.85;

/**
 * LE Pressable « vivant » de l'app : s'enfonce (échelle + opacité) au toucher
 * avec un ressort vif, joue un retour haptique optionnel, et ne décale jamais
 * la mise en page (transform seul). Respecte « animations réduites » : plus de
 * mise à l'échelle, l'opacité reste comme repère tactile.
 */
export function PressableScale({
  haptic,
  scaleTo = 0.97,
  onPress,
  onPressIn,
  onPressOut,
  accessibilityRole,
  children,
  style,
  ...rest
}: PressableScaleProps): ReactElement {
  const reduceMotion = useReducedMotion();
  const pressed = useSharedValue(0);

  const animatedStyle = useAnimatedStyle(() => {
    const opacity = 1 - pressed.value * (1 - PRESSED_OPACITY);
    if (reduceMotion) {
      return { opacity };
    }
    const scale = 1 - pressed.value * (1 - scaleTo);
    return { opacity, transform: [{ scale }] };
  });

  const handlePressIn = (event: GestureResponderEvent) => {
    pressed.value = reduceMotion ? withTiming(1, { duration: 80 }) : withSpring(1, SPRING);
    onPressIn?.(event);
  };

  const handlePressOut = (event: GestureResponderEvent) => {
    pressed.value = reduceMotion ? withTiming(0, { duration: 120 }) : withSpring(0, SPRING);
    onPressOut?.(event);
  };

  const handlePress = (event: GestureResponderEvent) => {
    if (haptic !== undefined) {
      hapticEngine[haptic]();
    }
    onPress?.(event);
  };

  return (
    <AnimatedPressable
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessibilityRole={accessibilityRole ?? 'button'}
      style={[style, animatedStyle]}
      {...rest}>
      {children}
    </AnimatedPressable>
  );
}

// Un seul nœud : le style consommateur (dont position absolue) et le transform
// animé cohabitent sur le Pressable lui-même.
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
