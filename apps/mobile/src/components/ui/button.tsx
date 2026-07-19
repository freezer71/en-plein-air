import { forwardRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type PressableProps,
  type PressableStateCallbackType,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Fonts, INK_SOLID, ON_INK, Radii, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { haptic } from '@/lib/haptics';

type Variant = 'primary' | 'secondary' | 'ink' | 'danger' | 'ghost';
type Size = 'md' | 'sm';

export interface ButtonProps extends Omit<PressableProps, 'children'> {
  label: string;
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  fullWidth?: boolean;
  /**
   * Retour haptique à l'appui (impact léger). Défaut : actif pour `primary` et
   * `danger` — les actions fortes —, silencieux ailleurs. Surchargeable.
   */
  haptic?: boolean;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// Ressort vif repris de PressableScale : enfoncement perçu sans rebond mou.
const SPRING = { stiffness: 320, damping: 26, mass: 0.6 } as const;
// Assombrissement historique du bouton, conservé à l'appui comme à l'état inactif.
const PRESSED_OPACITY = 0.55;
const PRESSED_SCALE = 0.97;

/**
 * LE bouton de l'application — mêmes hauteurs (48 / 36), même rayon pilule,
 * mêmes couleurs partout :
 *   primary = rouge balisage · ink = vert sapin · secondary = contour ·
 *   danger = contour rouge · ghost = texte seul.
 *
 * Vivant à l'appui : léger enfoncement (échelle + opacité) au ressort, retour
 * haptique pour les actions fortes. Accessible : rôle bouton, état busy/disabled,
 * hauteur minimale (Dynamic Type) et libellé plafonné.
 */
export const Button = forwardRef<View, ButtonProps>(function Button(
  {
    label,
    variant = 'primary',
    size = 'md',
    loading,
    fullWidth,
    disabled,
    style,
    haptic: hapticProp,
    onPress,
    onPressIn,
    onPressOut,
    ...rest
  },
  ref,
) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const pressed = useSharedValue(0);

  const palette: Record<Variant, { bg: string; fg: string; border?: string }> = {
    // primary/ink = texte sur aplat plein (blaze / encre) → ON_INK.
    primary: { bg: theme.blaze, fg: ON_INK },
    ink: { bg: INK_SOLID, fg: ON_INK },
    secondary: { bg: 'transparent', fg: theme.text, border: theme.contour },
    danger: { bg: 'transparent', fg: theme.blaze, border: theme.blaze },
    ghost: { bg: 'transparent', fg: theme.textSecondary },
  };
  const spec = palette[variant];
  const dimmed = Boolean(disabled) || Boolean(loading);
  const hapticEnabled = hapticProp ?? (variant === 'primary' || variant === 'danger');

  const animatedStyle = useAnimatedStyle(() => {
    if (dimmed) {
      return { opacity: PRESSED_OPACITY, transform: [{ scale: 1 }] };
    }
    const opacity = 1 - pressed.value * (1 - PRESSED_OPACITY);
    if (reduceMotion) {
      return { opacity, transform: [{ scale: 1 }] };
    }
    const scale = 1 - pressed.value * (1 - PRESSED_SCALE);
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
    if (hapticEnabled) haptic.impact('light');
    onPress?.(event);
  };

  // Le style peut être fourni sous forme de fonction (API Pressable) : on le
  // résout à l'état repos, l'enfoncement étant désormais porté par l'animation.
  const resolvedStyle =
    typeof style === 'function' ? style({ pressed: false } as PressableStateCallbackType) : style;

  return (
    <AnimatedPressable
      ref={ref}
      disabled={dimmed}
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessibilityRole="button"
      accessibilityState={{ disabled: dimmed, busy: Boolean(loading) }}
      style={[
        styles.base,
        size === 'md' ? styles.md : styles.sm,
        { backgroundColor: spec.bg },
        spec.border != null && { borderWidth: 1.5, borderColor: spec.border },
        fullWidth && styles.fullWidth,
        animatedStyle,
        resolvedStyle,
      ]}
      {...rest}>
      {loading ? (
        <ActivityIndicator size="small" color={spec.fg} />
      ) : (
        <Text
          maxFontSizeMultiplier={1.6}
          style={[styles.label, size === 'sm' && styles.labelSm, { color: spec.fg }]}>
          {label}
        </Text>
      )}
    </AnimatedPressable>
  );
});

const styles = StyleSheet.create({
  base: {
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  md: {
    minHeight: 48,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  sm: {
    minHeight: 36,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
  },
  fullWidth: {
    alignSelf: 'stretch',
  },
  label: {
    fontFamily: Fonts.sansSemiBold,
    fontSize: 15,
    textAlign: 'center',
  },
  labelSm: {
    fontSize: 13,
  },
});
