import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { EffortBadge } from '@/components/effort-badge';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radii, Spacing } from '@/constants/theme';
import type { TrailSummary } from '@/features/trails/api';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

/** Carte de sentier des listes (Explorer, Favoris). */
export function TrailRow({ trail }: { trail: TrailSummary }) {
  const theme = useTheme();
  return (
    <Link href={`/sentier/${trail.slug}`} asChild>
      <Pressable testID={`trail-${trail.slug}`}>
        <ThemedView
          type="backgroundElement"
          style={[styles.card, { borderColor: theme.contour }]}>
          <ThemedText type="subtitle">{trail.name}</ThemedText>
          <ThemedText type="small">
            {(trail.lengthM / 1000).toFixed(1)} {t('trails.km')}
            {trail.ascentM != null && `  ·  +${trail.ascentM} m`}
            {trail.durationEstMin != null &&
              `  ·  ${formatHours(trail.durationEstMin)}`}
          </ThemedText>
          <View style={styles.footer}>
            {trail.effortLevel != null && <EffortBadge level={trail.effortLevel} />}
            {trail.distanceM != null && (
              <ThemedText type="small" themeColor="textSecondary">
                {t('trails.at', { km: (trail.distanceM / 1000).toFixed(1) })}
              </ThemedText>
            )}
          </View>
        </ThemedView>
      </Pressable>
    </Link>
  );
}

function formatHours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  return `${h} h ${String(minutes % 60).padStart(2, '0')}`;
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
