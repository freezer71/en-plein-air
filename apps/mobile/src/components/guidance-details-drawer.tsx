import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import {
  formatDistanceIn,
  formatDistanceM,
  type DistanceUnit,
  // Le composant homonyme ci-dessous rend la courbe ; ce type-là décrit la
  // donnée. Alias pour que les deux cohabitent sans ambiguïté dans ce fichier.
  type ElevationProfile as ElevationProfileData,
  type LatLng,
  type OutingTimer,
} from '@epa/core';
import { ElevationProfile } from '@/components/elevation-profile';
import { ArrowDownIcon } from '@/components/icons';
import { OutingClock } from '@/components/outing-clock';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { PressableScale } from '@/components/ui/pressable-scale';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Fonts, Radii, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

export interface GuidanceDetailsDrawerProps {
  open: boolean;
  onToggle: () => void;
  /** Distance parcourue le long du tracé — null tant qu'aucun fix GPS. */
  traveledM: number | null;
  /** Écart perpendiculaire au tracé — null tant qu'aucun guidage. */
  crossTrackM: number | null;
  timer: OutingTimer;
  paused: boolean;
  unit: DistanceUnit;
  onUnitChange: (unit: DistanceUnit) => void;
  profile: ElevationProfileData | null;
  /** Tracé carto, pour situer le curseur du profil. */
  line: readonly LatLng[];
  /** Abscisse de la position dans l'ESPACE PROFIL (m) — null sans fix. */
  alongProfileM: number | null;
  /** D+/D− déjà traversés et ceux qui restent, calculés par l'écran. */
  traverse: {
    passe: { ascentM: number; descentM: number };
    avenir: { ascentM: number; descentM: number };
  } | null;
  onTogglePause: () => void;
  onFinish: () => void;
}

const UNIT_OPTIONS = [
  { value: 'km', labelKey: 'outing.unitKmShort', testID: 'outing-unit-km' },
  { value: 'm', labelKey: 'outing.unitMShort', testID: 'outing-unit-m' },
] as const satisfies readonly { value: DistanceUnit; labelKey: string; testID: string }[];

/**
 * Tiroir « Détails » du panneau de guidage : tout ce qui n'est PAS la distance
 * restante — parcouru, écart, chrono, profil, unité, Pause/Terminer. Replié par
 * défaut : en marche, l'écran doit tenir en un chiffre et une carte.
 *
 * Le chrono (`OutingClock`) est monté ICI et nulle part ailleurs : son tick
 * 1 Hz ne tourne donc que tiroir ouvert, jamais pendant les heures où le
 * randonneur marche avec l'écran replié.
 *
 * L'en-tête est toujours rendu (sinon il n'y aurait plus rien à toucher pour
 * rouvrir) ; le contenu, lui, est monté/démonté sec — pas d'animation de
 * hauteur, qui ferait sauter la carte au-dessus pendant 300 ms.
 */
export function GuidanceDetailsDrawer({
  open,
  onToggle,
  traveledM,
  crossTrackM,
  timer,
  paused,
  unit,
  onUnitChange,
  profile,
  line,
  alongProfileM,
  traverse,
  onTogglePause,
  onFinish,
}: GuidanceDetailsDrawerProps) {
  const theme = useTheme();
  const hasProfile = profile != null && profile.length >= 2;
  const profileTotalM = hasProfile ? (profile[profile.length - 1]?.[0] ?? 0) : 0;

  return (
    <View style={styles.drawer}>
      <PressableScale
        onPress={onToggle}
        haptic="selection"
        testID="guidance-details-toggle"
        accessibilityRole="button"
        accessibilityLabel={t('outing.details')}
        accessibilityState={{ expanded: open }}
        style={styles.header}>
        {/* Chevron retourné à l'ouverture : le tiroir se referme vers le bas. */}
        <View style={open ? styles.chevronOpen : undefined}>
          <ArrowDownIcon size={16} color={theme.textSecondary} />
        </View>
        <ThemedText type="smallBold" themeColor="textSecondary">
          {t('outing.details')}
        </ThemedText>
      </PressableScale>

      {open && (
        <Animated.View
          entering={FadeInDown.duration(180)}
          style={styles.content}
          testID="guidance-details-drawer">
          {/* Stats inertes : la bascule d'unité a son propre contrôle plus bas,
              un tap sur un chiffre ne doit plus rien changer en douce. */}
          <View style={styles.statsRow}>
            <View style={styles.stat}>
              <ThemedText type="small" themeColor="textSecondary">
                {t('outing.traveled')}
              </ThemedText>
              <ThemedText
                style={styles.statValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                testID="outing-traveled">
                {traveledM == null ? '—' : formatDistanceIn(unit, traveledM)}
              </ThemedText>
            </View>
            <View style={styles.stat}>
              <ThemedText type="small" themeColor="textSecondary">
                {t('outing.offTrackDistance')}
              </ThemedText>
              {/* L'écart reste en format adaptatif : c'est une précision de
                  guidage, toujours lue en mètres sur le terrain. */}
              <ThemedText
                style={styles.statValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                testID="outing-crosstrack">
                {crossTrackM == null ? '—' : formatDistanceM(crossTrackM)}
              </ThemedText>
            </View>
            <View style={styles.stat}>
              <ThemedText type="small" themeColor="textSecondary">
                {t('outing.elapsed')}
              </ThemedText>
              <OutingClock timer={timer} dimmed={paused} />
            </View>
          </View>

          {hasProfile && (
            <View style={[styles.profileCard, { borderColor: theme.contour }]}>
              <ElevationProfile profile={profile} line={line} positionM={alongProfileM} />
              {/* Récap du tronçon traversé et de ce qui attend — absent tant
                  qu'aucun fix n'a situé le randonneur sur le profil. */}
              {traverse && alongProfileM != null && (
                <View style={styles.profileSummary}>
                  <ThemedText
                    type="small"
                    themeColor="textSecondary"
                    numberOfLines={1}
                    testID="outing-profile-passe">
                    {t('outing.profilePast', {
                      distance: formatDistanceIn(unit, alongProfileM),
                      dplus: Math.round(traverse.passe.ascentM),
                      dminus: Math.round(traverse.passe.descentM),
                    })}
                  </ThemedText>
                  <ThemedText
                    type="small"
                    themeColor="textSecondary"
                    numberOfLines={1}
                    testID="outing-profile-avenir">
                    {t('outing.profileAhead', {
                      distance: formatDistanceIn(unit, profileTotalM - alongProfileM),
                      dplus: Math.round(traverse.avenir.ascentM),
                      dminus: Math.round(traverse.avenir.descentM),
                    })}
                  </ThemedText>
                </View>
              )}
            </View>
          )}

          <View style={styles.unitBlock}>
            <ThemedText type="small" themeColor="textSecondary">
              {t('outing.unitLabel')}
            </ThemedText>
            <SegmentedControl<DistanceUnit>
              options={UNIT_OPTIONS.map((o) => ({
                value: o.value,
                label: t(o.labelKey),
                testID: o.testID,
              }))}
              value={unit}
              onChange={onUnitChange}
              accessibilityLabel={t('outing.unitLabel')}
            />
          </View>

          <View style={styles.actionsRow}>
            <View style={styles.flex}>
              <Button
                label={paused ? t('outing.resume') : t('outing.pause')}
                variant="secondary"
                fullWidth
                onPress={onTogglePause}
                testID="outing-pause"
              />
            </View>
            <View style={styles.flex}>
              {/* La confirmation reste à l'écran : c'est lui qui sait ce qu'il
                  y a à clôturer (chrono, marqueurs, récap). */}
              <Button
                label={t('outing.finish')}
                variant="danger"
                fullWidth
                onPress={onFinish}
                testID="outing-finish"
              />
            </View>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  drawer: {
    gap: Spacing.three,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 44,
  },
  chevronOpen: {
    transform: [{ rotate: '180deg' }],
  },
  content: {
    gap: Spacing.three,
  },
  statsRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  stat: {
    flex: 1,
    gap: 2,
  },
  // Taille à garder synchronisée avec la copie de `outing-clock.tsx`, qui
  // occupe la troisième colonne de cette même rangée.
  statValue: {
    fontFamily: Fonts.display,
    fontSize: 30,
    lineHeight: 36,
    fontVariant: ['tabular-nums'],
  },
  // Même facture que la carte profil de la fiche sentier.
  profileCard: {
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.three,
  },
  profileSummary: {
    marginTop: Spacing.two,
    gap: 2,
  },
  unitBlock: {
    gap: Spacing.two,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: Spacing.three,
  },
  flex: {
    flex: 1,
  },
});
