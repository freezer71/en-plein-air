import { Link } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { formatDistanceM, formatDurationMin, formatKmValue } from '@epa/core';
import { EffortBadge } from '@/components/effort-badge';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Radii, Spacing } from '@/constants/theme';
import type { TrailSummary } from '@/features/trails/api';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

/** Carte de sentier des listes (Explorer, Favoris). */
export function TrailRow({ trail }: { trail: TrailSummary }) {
  const theme = useTheme();
  const a11yLabel = [
    trail.name,
    formatDistanceM(trail.lengthM),
    trail.ascentM != null ? `+${trail.ascentM} m` : null,
    trail.durationEstMin != null ? formatDurationMin(trail.durationEstMin) : null,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <Link href={`/sentier/${trail.slug}`} asChild>
      <PressableScale
        testID={`trail-${trail.slug}`}
        accessibilityRole="button"
        accessibilityLabel={a11yLabel}>
        <ThemedView
          type="backgroundElement"
          style={[styles.card, { borderColor: theme.contour }]}>
          <ThemedText type="subtitle">{trail.name}</ThemedText>
          <ThemedText type="small">
            {formatDistanceM(trail.lengthM)}
            {trail.ascentM != null && `  ·  +${trail.ascentM} m`}
            {trail.durationEstMin != null &&
              `  ·  ${formatDurationMin(trail.durationEstMin)}`}
          </ThemedText>
          <View style={styles.footer}>
            {trail.effortLevel != null && <EffortBadge level={trail.effortLevel} />}
            {trail.distanceM != null && (
              <ThemedText type="small" themeColor="textSecondary">
                {t('trails.at', { km: formatKmValue(trail.distanceM) })}
              </ThemedText>
            )}
          </View>
        </ThemedView>
      </PressableScale>
    </Link>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.one,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: 2,
  },
});
