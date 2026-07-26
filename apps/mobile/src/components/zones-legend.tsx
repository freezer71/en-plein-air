import { StyleSheet, View } from 'react-native';

import { ZONE_COLORS } from '@/components/zones-layer';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';
import { useMapStyle } from '@/lib/map-styles';

/**
 * Légende compacte de la couche zones réglementées, posée en surimpression
 * des cartes quand la couche est visible — sans elle, les aplats rouge/orange
 * sont muets. Bas-gauche, relevée au-dessus du wordmark MapLibre (même cote
 * que l'attribution IGN, qui vit à droite). `bottom` se surcharge quand la
 * carte vit sous une tab bar flottante (Explorer) qui recouvrirait la cote
 * par défaut.
 */
export function ZonesLegend({ bottom = 44 }: { bottom?: number }) {
  const zonesEnabled = useMapStyle((s) => s.zonesEnabled);
  const theme = useTheme();

  if (!zonesEnabled) return null;

  const rows: { color: string; labelKey: string }[] = [
    { color: ZONE_COLORS.interdit, labelKey: 'regulation.legendInterdit' },
    { color: ZONE_COLORS.reglemente, labelKey: 'regulation.legendReglemente' },
    { color: ZONE_COLORS.info, labelKey: 'regulation.legendInfo' },
  ];

  return (
    <View
      style={[
        styles.card,
        { bottom, backgroundColor: theme.backgroundElement, borderColor: theme.contour },
      ]}
      pointerEvents="none"
      testID="zones-legend">
      {rows.map((row) => (
        <View key={row.labelKey} style={styles.row}>
          <View style={[styles.dot, { backgroundColor: row.color }]} />
          <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
            {t(row.labelKey)}
          </ThemedText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    left: 8,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 5,
    gap: 2,
    shadowColor: '#000000', // fixe : ombre portée, noire quel que soit le thème
    shadowOpacity: 0.15,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  label: {
    fontSize: 11,
    lineHeight: 14,
  },
});
