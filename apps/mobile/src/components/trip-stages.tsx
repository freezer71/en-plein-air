import { StyleSheet, View } from 'react-native';

import { formatDistanceM, formatDurationMin, formatKmValue, type PlanStage } from '@epa/core';
import { FinishIcon, TentIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radii, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

/** Cartes d'étapes journalières d'un trip (dérivées des coupures). */
export function TripStages({ stages }: { stages: PlanStage[] }) {
  const theme = useTheme();
  return (
    <View style={styles.list} testID="trip-stages">
      {stages.map((stage) => {
        const last = stage.dayIndex === stages.length - 1;
        return (
          <ThemedView
            key={stage.dayIndex}
            type="backgroundElement"
            style={[styles.card, { borderColor: theme.contour }]}>
            <ThemedText type="subtitle">
              {t('trips.stage', { n: stage.dayIndex + 1 })}
            </ThemedText>
            <ThemedText type="small">
              {t('trips.stageSummary', {
                distance: formatDistanceM(stage.distanceM),
                dplus: Math.round(stage.ascentM),
                duration: formatDurationMin(stage.durationMin),
              })}
            </ThemedText>
            <View style={styles.endRow}>
              {last ? (
                <FinishIcon size={14} color={theme.textSecondary} />
              ) : stage.endSpot ? (
                <TentIcon size={14} color={theme.textSecondary} />
              ) : null}
              <ThemedText type="small" themeColor="textSecondary" style={styles.endText}>
                {last
                  ? t('trips.endAtFinish')
                  : stage.endSpot
                    ? t('trips.endAtSpot', { km: formatKmValue(stage.endM) })
                    : t('trips.endNoSpot', { km: formatKmValue(stage.endM) })}
              </ThemedText>
            </View>
          </ThemedView>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: Spacing.two,
  },
  card: {
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.three,
    gap: 2,
  },
  endRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  endText: {
    flexShrink: 1,
  },
});
