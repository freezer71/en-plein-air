import { forwardRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
} from 'react-native';

import { Fonts, INK_SOLID, Radii, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Variant = 'primary' | 'secondary' | 'ink' | 'danger' | 'ghost';
type Size = 'md' | 'sm';

export interface ButtonProps extends Omit<PressableProps, 'children'> {
  label: string;
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  fullWidth?: boolean;
}

/**
 * LE bouton de l'application — mêmes hauteurs (48 / 36), même rayon pilule,
 * mêmes couleurs partout :
 *   primary = rouge balisage · ink = vert sapin · secondary = contour ·
 *   danger = contour rouge · ghost = texte seul.
 */
export const Button = forwardRef<View, ButtonProps>(function Button(
  { label, variant = 'primary', size = 'md', loading, fullWidth, disabled, style, ...rest },
  ref,
) {
  const theme = useTheme();

  const palette: Record<Variant, { bg: string; fg: string; border?: string }> = {
    primary: { bg: theme.blaze, fg: '#ffffff' },
    ink: { bg: INK_SOLID, fg: '#ffffff' },
    secondary: { bg: 'transparent', fg: theme.text, border: theme.contour },
    danger: { bg: 'transparent', fg: theme.blaze, border: theme.blaze },
    ghost: { bg: 'transparent', fg: theme.textSecondary },
  };
  const spec = palette[variant];
  const dimmed = disabled || loading;

  return (
    <Pressable
      ref={ref}
      disabled={dimmed}
      style={(state) => [
        styles.base,
        size === 'md' ? styles.md : styles.sm,
        { backgroundColor: spec.bg },
        spec.border != null && { borderWidth: 1.5, borderColor: spec.border },
        fullWidth && styles.fullWidth,
        (state.pressed || dimmed) && styles.dimmed,
        typeof style === 'function' ? style(state) : style,
      ]}
      {...rest}>
      {loading ? (
        <ActivityIndicator size="small" color={spec.fg} />
      ) : (
        <Text
          style={[
            styles.label,
            size === 'sm' && styles.labelSm,
            { color: spec.fg },
          ]}>
          {label}
        </Text>
      )}
    </Pressable>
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
    height: 48,
    paddingHorizontal: Spacing.four,
  },
  sm: {
    height: 36,
    paddingHorizontal: Spacing.three,
  },
  fullWidth: {
    alignSelf: 'stretch',
  },
  dimmed: {
    opacity: 0.55,
  },
  label: {
    fontFamily: Fonts.sansSemiBold,
    fontSize: 15,
  },
  labelSm: {
    fontSize: 13,
  },
});
