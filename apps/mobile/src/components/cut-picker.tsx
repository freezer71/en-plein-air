import { StyleSheet, View } from 'react-native';

import { cutCandidates, formatKmValue } from '@epa/core';
import { TentIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

interface SpotLike {
  alongM: number;
}

/**
 * Sélecteur de coupure : fait naviguer la nuit `index` parmi les spots
 * bivouac candidats (strictement entre les coupures voisines).
 */
export function CutPicker({
  index,
  cuts,
  spots,
  lengthM,
  onChange,
}: {
  index: number;
  cuts: number[];
  spots: readonly SpotLike[];
  lengthM: number;
  onChange: (cuts: number[]) => void;
}) {
  const theme = useTheme();
  const candidates = cutCandidates(spots, cuts, index, lengthM);
  const current = cuts[index]!;
  const position = candidates.findIndex((s) => s.alongM === current);
  const onSpot = position >= 0;

  const move = (delta: number) => {
    // Hors spot (coupure idéale) : ‹ prend le candidat juste avant, › juste après.
    let target: SpotLike | undefined;
    if (onSpot) {
      target = candidates[position + delta];
    } else if (delta < 0) {
      target = [...candidates].reverse().find((s) => s.alongM < current);
    } else {
      target = candidates.find((s) => s.alongM > current);
    }
    if (!target) return;
    const next = [...cuts];
    next[index] = target.alongM;
    onChange(next);
  };

  const arrowStyle = (enabled: boolean) => [
    styles.arrow,
    { borderColor: theme.contour },
    !enabled && styles.arrowDisabled,
  ];
  const canPrev = candidates.some((s) => s.alongM < current);
  const canNext = candidates.some((s) => s.alongM > current);

  return (
    <View style={styles.row} testID={`cut-picker-${index}`}>
      <ThemedText type="small" themeColor="textSecondary" style={styles.night}>
        {t('trips.stage', { n: index + 1 })}
      </ThemedText>
      <PressableScale
        onPress={() => move(-1)}
        disabled={!canPrev}
        haptic="selection"
        testID={`cut-prev-${index}`}
        accessibilityRole="button"
        accessibilityLabel={t('trips.moveCut')}
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
        <View style={arrowStyle(canPrev)}>
          <ThemedText>‹</ThemedText>
        </View>
      </PressableScale>
      <View style={styles.value}>
        {onSpot && <TentIcon size={14} color={theme.text} />}
        <ThemedText testID={`cut-value-${index}`} numberOfLines={1} style={styles.valueText}>
          {onSpot
            ? t('trips.endAtSpot', { km: formatKmValue(current) })
            : t('trips.endNoSpot', { km: formatKmValue(current) })}
        </ThemedText>
      </View>
      <PressableScale
        onPress={() => move(1)}
        disabled={!canNext}
        haptic="selection"
        testID={`cut-next-${index}`}
        accessibilityRole="button"
        accessibilityLabel={t('trips.moveCut')}
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
        <View style={arrowStyle(canNext)}>
          <ThemedText>›</ThemedText>
        </View>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  night: {
    width: 52,
  },
  arrow: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowDisabled: {
    opacity: 0.3,
  },
  value: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  valueText: {
    flexShrink: 1,
    textAlign: 'center',
  },
});
