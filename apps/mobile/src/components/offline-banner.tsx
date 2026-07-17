import { StyleSheet, View } from 'react-native';

import { formatDurationMin } from '@epa/core';
import { SatelliteIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useConnectivity } from '@/hooks/use-connectivity';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

/** Âge en minutes d'un horodatage de cache (0 si absent) — cf. fiche sentier. */
function minutesSince(storedAt: number | null): number {
  return storedAt != null ? (Date.now() - storedAt) / 60000 : 0;
}

/**
 * Bandeau fin réutilisable, à glisser sous le header des écrans de liste.
 * Visible dès que les données affichées viennent du cache disque (`stale`) OU
 * que l'appareil est explicitement hors ligne. Quand la donnée est datée, on
 * annonce son âge (« enregistrées il y a 2 h ») ; sinon un simple « Hors ligne ».
 */
export function OfflineBanner({
  stale,
  storedAt,
}: {
  stale: boolean;
  storedAt: number | null;
}) {
  const theme = useTheme();
  const { offline } = useConnectivity();

  if (!stale && !offline) return null;

  const label =
    stale && storedAt != null
      ? t('app.offlineData', { age: formatDurationMin(minutesSince(storedAt)) })
      : t('app.offlineLabel');

  return (
    <View
      style={[
        styles.banner,
        { backgroundColor: theme.backgroundSelected, borderBottomColor: theme.contour },
      ]}
      accessibilityRole="text"
      testID="offline-banner">
      <SatelliteIcon size={16} color={theme.textSecondary} />
      <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  label: {
    flex: 1,
  },
});
