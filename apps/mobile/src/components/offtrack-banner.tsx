import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { formatDistanceM } from '@epa/core';
import { GUIDANCE_SLOT_MIN_HEIGHT } from '@/components/guidance-status-block';
import { NavigationIcon, WarningIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { ON_INK, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

export interface OfftrackBannerProps {
  /** Écart perpendiculaire au tracé, en mètres. */
  crossTrackM: number;
  /**
   * Rotation écran de la flèche vers le tracé (degrés). null = orientation du
   * téléphone inconnue : pointer au hasard serait pire que de ne rien montrer.
   */
  rotationDeg: number | null;
}

/**
 * Bandeau « vous vous écartez du sentier » : il PREND LA PLACE du bloc statut
 * dans le panneau (même `minHeight`, importée de `guidance-status-block`) au
 * lieu de s'empiler dessus — hors du tracé, la distance restante n'a plus de
 * sens, seul le retour au sentier compte.
 *
 * Aplat blaze pleine largeur, écart chiffré, et une flèche orientée vers le
 * tracé : de quoi savoir où aller sans quitter des yeux le terrain.
 */
export function OfftrackBanner({ crossTrackM, rotationDeg }: OfftrackBannerProps) {
  const theme = useTheme();

  return (
    <Animated.View
      entering={FadeInDown.duration(220)}
      style={[styles.banner, { backgroundColor: theme.blaze }]}
      testID="outing-offtrack">
      <WarningIcon size={20} color={ON_INK} />
      <View style={styles.texts}>
        <ThemedText type="smallBold" style={styles.onInk}>
          {t('outing.offTrack')}
        </ThemedText>
        <ThemedText type="small" style={styles.onInk}>
          {t('outing.offTrackAt', { distance: formatDistanceM(crossTrackM) })}
        </ThemedText>
      </View>
      {/* Largeur réservée même sans cap connu : la flèche s'efface, le bandeau
          ne se réorganise pas sous les yeux du randonneur. */}
      <View
        style={[
          styles.arrow,
          rotationDeg == null
            ? styles.arrowHidden
            : { transform: [{ rotate: `${rotationDeg}deg` }] },
        ]}
        testID="offtrack-arrow">
        <NavigationIcon size={32} color={ON_INK} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  banner: {
    // Même slot que GuidanceStatusBlock — voir la constante partagée.
    minHeight: GUIDANCE_SLOT_MIN_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: 12,
    padding: Spacing.three,
  },
  texts: {
    flex: 1,
    gap: 2,
  },
  // Texte posé sur l'aplat blaze : blanc dans les deux thèmes.
  onInk: {
    color: ON_INK,
  },
  arrow: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowHidden: {
    opacity: 0,
  },
});
