import { useState } from 'react';
import { Linking, Platform, Share, StyleSheet, View } from 'react-native';

import { type LatLng } from '@epa/core';

import { ArrowDownIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Fonts, Radii, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

/**
 * Numéros mis en avant : le 112 (réflexe montagne, passe par n'importe quel
 * réseau) et le 114 (SMS — sourds/malentendants, et réseau trop faible pour
 * un appel).
 */
const PRIMARY_NUMBERS = [
  { number: '112', labelKey: 'emergency.call112', descKey: 'emergency.call112Desc', url: 'tel:112' },
  { number: '114', labelKey: 'emergency.sms114', descKey: 'emergency.sms114Desc', url: 'sms:114' },
] as const;

/**
 * Numéro médical, gardé visible aux côtés du 112 et du 114 : c'est le troisième
 * réflexe, celui d'une urgence médicale sans notion de secours en montagne.
 */
const MEDICAL_NUMBER = { number: '15', labelKey: 'emergency.samu', url: 'tel:15' } as const;

/**
 * Numéros spécialisés, repliés derrière « Autres numéros » : ils existent, mais
 * les faire défiler en panique devant le 112 coûte des secondes. En rando, la
 * gendarmerie, les pompiers et le secours en mer sont des cas de bord.
 */
const SECONDARY_NUMBERS = [
  { number: '17', labelKey: 'emergency.police', url: 'tel:17' },
  { number: '18', labelKey: 'emergency.pompiers', url: 'tel:18' },
  { number: '196', labelKey: 'emergency.mer', url: 'tel:196' },
] as const;

/**
 * Ouvre un lien `tel:` / `sms:`. Sans app compatible (simulateur, iPad Wi-Fi),
 * la promesse est rejetée : on l'absorbe plutôt que de faire remonter une
 * erreur non gérée — l'utilisateur voit déjà le numéro en clair sur la carte.
 */
function openUrgent(url: string): void {
  Linking.openURL(url).catch(() => {});
}

/**
 * Corps du SMS de détresse pré-rempli. La syntaxe du paramètre diffère par
 * plateforme : iOS attend `&body=`, Android `?body=` — l'autre forme est
 * ignorée (SMS vide) sur chaque plateforme.
 */
function smsWithPositionUrl(coords: LatLng): string {
  const body = encodeURIComponent(positionMessage(coords));
  return Platform.select({
    ios: `sms:114&body=${body}`,
    default: `sms:114?body=${body}`,
  });
}

/** Coordonnées en degrés décimaux, 5 décimales (~1 m) — le format dicté aux secours. */
function formatCoords(coords: LatLng): string {
  return `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`;
}

function positionMessage(coords: LatLng): string {
  return t('emergency.smsBody', {
    lat: coords.lat.toFixed(5),
    lng: coords.lng.toFixed(5),
  });
}

export interface EmergencyCardProps {
  /**
   * Position GPS courante. Fournie uniquement là où un fix existe déjà
   * (guidage) : la carte ne déclenche jamais de demande de géolocalisation.
   */
  coords?: LatLng | null;
}

/**
 * Carte « En cas d'urgence » : numéros de secours joignables en un tap et,
 * quand la position est connue, coordonnées à dicter + SMS 114 pré-rempli.
 * Pensée pour être lisible en panique : gros chiffres, pas de navigation.
 */
export function EmergencyCard({ coords }: EmergencyCardProps) {
  const theme = useTheme();
  const separator = { borderTopWidth: 1, borderColor: theme.contour };
  // Repli des numéros spécialisés : jamais persisté, la carte s'ouvre toujours
  // sur les trois réflexes.
  const [moreOpen, setMoreOpen] = useState(false);

  return (
    <ThemedView
      type="backgroundElement"
      style={[styles.card, { borderColor: theme.contour }]}
      testID="emergency-card">
      <ThemedText type="subtitle">{t('emergency.title')}</ThemedText>

      {PRIMARY_NUMBERS.map((entry, index) => (
        <PressableScale
          key={entry.number}
          haptic="selection"
          accessibilityRole="button"
          accessibilityLabel={t('emergency.callLabel', { number: entry.number })}
          testID={`emergency-${entry.number}`}
          onPress={() => openUrgent(entry.url)}
          style={[styles.row, index > 0 && separator]}>
          <View style={styles.rowText}>
            {/* Blaze : le rouge du balisage sert ici de repère d'urgence. */}
            <ThemedText themeColor="blaze" style={styles.primaryLabel}>
              {t(entry.labelKey)}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {t(entry.descKey)}
            </ThemedText>
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            ›
          </ThemedText>
        </PressableScale>
      ))}

      <PressableScale
        haptic="selection"
        accessibilityRole="button"
        accessibilityLabel={t('emergency.callLabel', { number: MEDICAL_NUMBER.number })}
        testID={`emergency-${MEDICAL_NUMBER.number}`}
        onPress={() => openUrgent(MEDICAL_NUMBER.url)}
        style={[styles.row, separator]}>
        <ThemedText type="small" style={styles.rowText}>
          {t(MEDICAL_NUMBER.labelKey)}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          ›
        </ThemedText>
      </PressableScale>

      <PressableScale
        haptic="selection"
        accessibilityRole="button"
        accessibilityLabel={t('emergency.moreNumbers')}
        accessibilityState={{ expanded: moreOpen }}
        testID="emergency-more"
        onPress={() => setMoreOpen((v) => !v)}
        style={[styles.row, separator]}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.rowText}>
          {t('emergency.moreNumbers')}
        </ThemedText>
        <View style={moreOpen ? styles.chevronOpen : undefined}>
          <ArrowDownIcon size={16} color={theme.textSecondary} />
        </View>
      </PressableScale>

      {moreOpen &&
        SECONDARY_NUMBERS.map((entry) => (
          <PressableScale
            key={entry.number}
            haptic="selection"
            accessibilityRole="button"
            accessibilityLabel={t('emergency.callLabel', { number: entry.number })}
            testID={`emergency-${entry.number}`}
            onPress={() => openUrgent(entry.url)}
            style={[styles.row, separator]}>
            <ThemedText type="small" style={styles.rowText}>
              {t(entry.labelKey)}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              ›
            </ThemedText>
          </PressableScale>
        ))}

      <ThemedText type="small" themeColor="textSecondary" style={styles.advice}>
        {t('emergency.advice')}
      </ThemedText>

      {coords && (
        <View style={[styles.position, separator]}>
          <ThemedText type="smallBold">{t('emergency.myPosition')}</ThemedText>
          {/* Sélectionnable : recopie manuelle possible même sans réseau ni
              feuille de partage. */}
          <ThemedText selectable style={styles.coords} testID="emergency-coords">
            {formatCoords(coords)}
          </ThemedText>
          <View style={styles.positionActions}>
            <Button
              label={t('emergency.sms114WithPosition')}
              variant="secondary"
              size="sm"
              fullWidth
              onPress={() => openUrgent(smsWithPositionUrl(coords))}
              testID="emergency-sms-position"
            />
            <Button
              label={t('emergency.share')}
              variant="ghost"
              size="sm"
              fullWidth
              onPress={() => {
                // La feuille de partage iOS propose « Copier » : pas besoin
                // d'un bouton de copie dédié.
                void Share.share({ message: positionMessage(coords) }).catch(() => {});
              }}
              testID="emergency-share"
            />
          </View>
        </View>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.four,
    gap: Spacing.two,
    marginBottom: Spacing.three,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingTop: Spacing.two,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  primaryLabel: {
    fontFamily: Fonts.sansSemiBold,
  },
  chevronOpen: {
    transform: [{ rotate: '180deg' }],
  },
  advice: {
    paddingTop: Spacing.two,
  },
  position: {
    gap: Spacing.two,
    paddingTop: Spacing.three,
  },
  coords: {
    fontFamily: Fonts.display,
    fontSize: 26,
    lineHeight: 32,
    fontVariant: ['tabular-nums'],
  },
  positionActions: {
    gap: Spacing.two,
  },
});
