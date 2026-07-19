import { StyleSheet, Text, View } from 'react-native';

import { PressableScale } from '@/components/ui/pressable-scale';
import { Fonts, Radii, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export interface SegmentedControlOption<T extends string> {
  value: T;
  label: string;
  testID?: string;
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedControlOption<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
}

/**
 * Bascule segmentée générique (pilule à N options mutuellement exclusives).
 * Pattern repo : layout/typo dans StyleSheet.create, couleurs du thème en inline
 * (jamais de hook dans StyleSheet.create). Segment = le PressableScale « vivant »
 * de l'app, avec retour haptique de sélection.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
}: SegmentedControlProps<T>) {
  const theme = useTheme();

  return (
    <View
      style={[styles.track, { backgroundColor: theme.backgroundSelected, borderColor: theme.contour }]}
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}>
      {options.map((option) => {
        const active = value === option.value;
        return (
          <PressableScale
            key={option.value}
            haptic="selection"
            style={[styles.segment, active && { backgroundColor: theme.backgroundElement }]}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            testID={option.testID}>
            <Text
              style={[
                styles.label,
                {
                  fontFamily: active ? Fonts.sansSemiBold : Fonts.sansMedium,
                  color: active ? theme.text : theme.textSecondary,
                },
              ]}>
              {option.label}
            </Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    borderRadius: Radii.pill,
    padding: Spacing.half,
    borderWidth: 1,
  },
  segment: {
    flex: 1,
    paddingVertical: Spacing.two,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radii.pill,
  },
  label: {
    fontSize: 13,
  },
});
