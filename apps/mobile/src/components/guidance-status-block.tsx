import { StyleSheet, View } from 'react-native';

import {
  formatDistanceIn,
  formatDurationMin,
  formatTimeOfDay,
  type DistanceUnit,
} from '@epa/core';
import { SatelliteIcon, SunsetIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

/**
 * Hauteur réservée au « slot d'état » du panneau de guidage : le bloc statut et
 * le bandeau hors-sentier s'y relaient, ils doivent donc mesurer pareil.
 * SOURCE UNIQUE — `offtrack-banner.tsx` l'importe : un bandeau plus court
 * ferait sauter la carte au-dessus à chaque bascule.
 *
 * 94 = la hauteur NATURELLE du bloc statut, au pixel près :
 *   libellé small (18) + gap (2) + valeur Fraunces 42 (48) + gap (2)
 *   + ligne secondaire (24).
 * Elle doit rester égale à cette somme, sinon la contrainte ne mord que d'un
 * côté et la bascule saute : à 92, le bloc mesurait ses 94 naturels pendant que
 * le bandeau (contenu 76) était clampé à 92.
 *
 * `minHeight` et non `height` des deux côtés : à très gros Dynamic Type le bloc
 * doit pouvoir grandir plutôt que rogner son texte. Un saut résiduel aux tailles
 * d'accessibilité extrêmes est un défaut cosmétique ; du texte coupé sur la
 * distance restante serait un défaut d'usage.
 */
export const GUIDANCE_SLOT_MIN_HEIGHT = 94;

/** Hauteur réservée à la ligne secondaire, contenu présent ou non. */
const SECONDARY_HEIGHT = 24;

/** fixe : ambre « la nuit tombe », identique clair/sombre (repère d'alerte douce). */
const NIGHT_AMBER = '#b26a00';

export interface GuidanceStatusBlockProps {
  /** Distance restante le long du tracé — null tant qu'aucun guidage. */
  remainingM: number | null;
  unit: DistanceUnit;
  /** Heure d'arrivée estimée (epoch ms) — null sans estimation fiable. */
  etaArrivalMs: number | null;
  /** Arrivée après la tombée de la nuit : la ligne ETA passe en ambre. */
  etaAfterDark: boolean;
  altitudeM: number | null;
  paused: boolean;
  /** Minutes de jour restantes quand il en reste moins d'une heure, sinon null. */
  nightMinutes: number | null;
  /** Tap sur la ligne nuit : ouvre la feuille Météo & bivouac. */
  onNightPress: () => void;
  /** Précision GPS dégradée (m, déjà arrondie par l'écran) — null si correcte. */
  gpsAccuracyM: number | null;
}

/**
 * Bloc d'état du guidage : LA distance restante en gros, et une seule ligne
 * secondaire sous elle. Un randonneur en marche lit un chiffre, pas un tableau
 * de bord — le reste (parcouru, écart, chrono) vit dans le tiroir Détails.
 *
 * La ligne secondaire est un slot à hauteur fixe qui hiérarchise ce qui compte
 * à cet instant : la pause d'abord (rien d'autre ne bouge), la nuit qui tombe
 * ensuite (tappable, elle mène au bivouac), l'arrivée et l'altitude sinon. La
 * précision GPS dégradée s'ajoute en suffixe : elle qualifie tout le reste.
 */
export function GuidanceStatusBlock({
  remainingM,
  unit,
  etaArrivalMs,
  etaAfterDark,
  altitudeM,
  paused,
  nightMinutes,
  onNightPress,
  gpsAccuracyM,
}: GuidanceStatusBlockProps) {
  const theme = useTheme();

  return (
    <View style={styles.block}>
      <ThemedText type="small" themeColor="textSecondary">
        {t('outing.remaining')}
      </ThemedText>
      {/* Jamais de vide : sans guidage, un cadratin discret tient la place du
          chiffre plutôt que de laisser le panneau s'effondrer. */}
      <ThemedText
        style={styles.remainingValue}
        themeColor={remainingM == null ? 'textSecondary' : undefined}
        numberOfLines={1}
        // PAS d'`adjustsFontSizeToFit` : sous la nouvelle architecture, iOS
        // recalcule l'échelle à chaque relayout du panneau (ouverture du tiroir
        // Détails, fermeture d'une modale) et s'effondre — vérification réelle :
        // « 5,2 km » rendu à ~8 pt dans une boîte pourtant restée à 354×48 pt,
        // et `minimumFontScale` n'est pas honoré. Le remède est de ne pas
        // dépendre de l'auto-réduction : la valeur tient très largement dans la
        // largeur du panneau à 42 pt (au pire « 12,3 km », ~180 pt sur 354), et
        // `maxFontSizeMultiplier` empêche le Dynamic Type de la faire déborder
        // du `lineHeight` de 48 dont dépend GUIDANCE_SLOT_MIN_HEIGHT.
        maxFontSizeMultiplier={1}
        testID="outing-remaining">
        {remainingM == null ? '—' : formatDistanceIn(unit, remainingM)}
      </ThemedText>

      {/* Slot à hauteur fixe : le contenu change (pause / nuit / arrivée), la
          hauteur non — sinon la carte au-dessus sauterait à chaque bascule. */}
      <View style={styles.secondary}>
        {paused ? (
          <ThemedText type="small" themeColor="textSecondary">
            {t('outing.paused')}
          </ThemedText>
        ) : nightMinutes != null ? (
          <PressableScale
            onPress={onNightPress}
            haptic="selection"
            testID="outing-night"
            accessibilityRole="button"
            // Pas d'accessibilityLabel : le texte enfant (« Nuit dans 45 min »)
            // EST l'information ; le hint dit seulement où mène le tap.
            accessibilityHint={t('outing.panelTitle')}
            // La ligne fait ~18 pt dans un slot de 24 : le débord vertical de
            // 13 pt porte la cible tactile à 44 pt effectifs (convention app).
            hitSlop={{ top: 13, bottom: 13, left: 8, right: 8 }}
            style={styles.nightRow}>
            <SunsetIcon size={14} color={NIGHT_AMBER} />
            <ThemedText type="smallBold" style={styles.nightText} numberOfLines={1}>
              {etaArrivalMs != null
                ? t('outing.nightEta', {
                    left: formatDurationMin(nightMinutes),
                    time: formatTimeOfDay(etaArrivalMs),
                  })
                : t('outing.nightBanner', { left: formatDurationMin(nightMinutes) })}
            </ThemedText>
          </PressableScale>
        ) : (
          <>
            {etaArrivalMs != null && (
              <ThemedText
                type="small"
                style={etaAfterDark ? styles.etaAfterDark : undefined}
                themeColor={etaAfterDark ? undefined : 'textSecondary'}
                numberOfLines={1}
                testID="outing-eta">
                {t('outing.eta', { time: formatTimeOfDay(etaArrivalMs) })}
              </ThemedText>
            )}
            {etaArrivalMs != null && altitudeM != null && (
              <ThemedText type="small" themeColor="textSecondary">
                ·
              </ThemedText>
            )}
            {altitudeM != null && (
              <ThemedText
                type="small"
                themeColor="textSecondary"
                numberOfLines={1}
                testID="outing-altitude">
                {t('outing.altitudeM', { alt: Math.round(altitudeM) })}
              </ThemedText>
            )}
          </>
        )}

        {/* Suffixe de fiabilité : une distance restante ne veut pas dire
            grand-chose quand le fix flotte à ±50 m — on le dit, en blaze. */}
        {gpsAccuracyM != null && (
          <View style={styles.gpsRow} testID="gps-accuracy">
            <SatelliteIcon size={14} color={theme.blaze} />
            <ThemedText type="small" style={{ color: theme.blaze }} numberOfLines={1}>
              {t('outing.gpsWeak', { accuracy: gpsAccuracyM })}
            </ThemedText>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    minHeight: GUIDANCE_SLOT_MIN_HEIGHT,
    // Les deux gaps de 2 sont comptés dans GUIDANCE_SLOT_MIN_HEIGHT : les
    // changer sans mettre la constante à jour réintroduit le saut de bascule.
    gap: 2,
  },
  // 42 pt : la seule valeur que le randonneur lit d'un coup d'œil, bras tendu.
  remainingValue: {
    fontFamily: Fonts.display,
    fontSize: 42,
    lineHeight: 48,
    fontVariant: ['tabular-nums'],
  },
  secondary: {
    height: SECONDARY_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  nightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    flexShrink: 1,
  },
  nightText: {
    color: NIGHT_AMBER,
    flexShrink: 1,
  },
  etaAfterDark: {
    color: NIGHT_AMBER,
  },
  gpsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    flexShrink: 1,
  },
});
