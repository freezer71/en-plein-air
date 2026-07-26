import { Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { PressableScale } from '@/components/ui/pressable-scale';
import { ZONE_COLORS } from '@/components/zones-layer';
import { Spacing } from '@/constants/theme';
import { ZONE_TYPE_LABEL_KEYS } from '@/features/zones/api';
import { useZoneSelection } from '@/features/zones/selection';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';
import { safeHttpUrl } from '@/lib/safe-url';

/** Lignes de légende, dans l'ordre décroissant de contrainte. */
const LEGEND_ROWS: { color: string; labelKey: string }[] = [
  { color: ZONE_COLORS.interdit, labelKey: 'regulation.legendInterdit' },
  { color: ZONE_COLORS.reglemente, labelKey: 'regulation.legendReglemente' },
  { color: ZONE_COLORS.info, labelKey: 'regulation.legendInfo' },
];

/**
 * Feuille de bas d'écran décrivant la ou les zones réglementées touchées par
 * un appui sur la carte. Montée une fois par carte et pilotée par le store
 * `useZoneSelection` : les cartes n'ont rien à savoir de son existence.
 *
 * Elle affiche le même contenu que l'encart « Réglementation bivouac » de la
 * fiche sentier (nom du site, famille d'espace protégé, règle, liens
 * officiels) — un aplat coloré sur la carte ne dit rien de la règle qu'il
 * matérialise.
 */
export function ZoneInfoSheet() {
  const zones = useZoneSelection((s) => s.zones);
  const close = useZoneSelection((s) => s.close);
  const theme = useTheme();

  return (
    <Modal
      visible={zones.length > 0}
      transparent
      animationType="slide"
      onRequestClose={close}>
      <View style={styles.flex}>
        <Pressable style={styles.sheetBackdrop} onPress={close} />
        <View
          style={[styles.sheet, { backgroundColor: theme.background }]}
          testID="zone-info-sheet">
          <View style={styles.handleWrap}>
            <View style={[styles.handle, { backgroundColor: theme.contour }]} />
          </View>
          <ThemedText type="subtitle">
            {t('regulation.sheetTitle', { count: zones.length })}
          </ThemedText>

          {/* Plusieurs zones superposées + une règle bavarde débordent vite :
              le contenu défile, la poignée et le bouton restent en place. */}
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}>
            {zones.map((zone) => {
              const officielle = safeHttpUrl(zone.urlOfficielle);
              const fiche = safeHttpUrl(zone.urlFiche);
              return (
                <View key={zone.id} style={styles.zone}>
                  <View style={styles.zoneHeader}>
                    <View
                      style={[styles.dot, { backgroundColor: ZONE_COLORS[zone.statut] }]}
                    />
                    <ThemedText type="small" style={styles.flexText}>
                      {zone.nomSite}
                      {'  '}
                      <ThemedText type="small" themeColor="textSecondary">
                        {t(ZONE_TYPE_LABEL_KEYS[zone.type] ?? 'regulation.title')}
                      </ThemedText>
                    </ThemedText>
                  </View>
                  <ThemedText type="small" themeColor="textSecondary">
                    {zone.regle}
                  </ThemedText>
                  {(officielle || fiche) && (
                    <View style={styles.links}>
                      {officielle && (
                        <PressableScale
                          onPress={() => void Linking.openURL(officielle)}
                          hitSlop={6}
                          accessibilityRole="link">
                          <ThemedText type="small" style={{ color: theme.blaze }}>
                            {t('regulation.seeRule')}
                          </ThemedText>
                        </PressableScale>
                      )}
                      {fiche && (
                        <PressableScale
                          onPress={() => void Linking.openURL(fiche)}
                          hitSlop={6}
                          accessibilityRole="link">
                          <ThemedText type="small" style={{ color: theme.blaze }}>
                            {t('regulation.inpnSheet')}
                          </ThemedText>
                        </PressableScale>
                      )}
                    </View>
                  )}
                </View>
              );
            })}

            {/* La légende des couleurs vit ici plutôt qu'en surimpression
                permanente des cartes : elle n'a de sens qu'au moment où l'on
                interroge une zone, et le champ de carte reste dégagé. */}
            <View style={[styles.legend, { borderTopColor: theme.contour }]}>
              {LEGEND_ROWS.map((row) => (
                <View key={row.labelKey} style={styles.legendRow}>
                  <View style={[styles.dot, { backgroundColor: row.color }]} />
                  <ThemedText type="small" themeColor="textSecondary" style={styles.flexText}>
                    {t(row.labelKey)}
                  </ThemedText>
                </View>
              ))}
            </View>
          </ScrollView>

          <Button
            label={t('regulation.close')}
            variant="ghost"
            fullWidth
            onPress={close}
            testID="zone-info-close"
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.35)', // fixe : scrim de la sheet
  },
  sheet: {
    padding: Spacing.four,
    paddingBottom: Spacing.six,
    gap: Spacing.two,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  handleWrap: {
    alignItems: 'center',
    paddingBottom: Spacing.two,
  },
  handle: {
    width: 40,
    height: 5,
    borderRadius: 999,
  },
  scroll: {
    // Plafond : la feuille ne mange jamais tout l'écran, la carte reste visible.
    maxHeight: 320,
  },
  scrollContent: {
    gap: Spacing.three,
  },
  zone: {
    gap: Spacing.one,
  },
  zoneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  links: {
    flexDirection: 'row',
    gap: Spacing.three,
  },
  flexText: {
    flexShrink: 1,
  },
  legend: {
    gap: Spacing.one,
    borderTopWidth: 1,
    paddingTop: Spacing.two,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
});
