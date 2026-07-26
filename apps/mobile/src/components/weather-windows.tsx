import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  defaultEntitlements,
  hasFeature,
  latestDeparture,
  scoreDays,
  weatherCodeInfo,
  type DailyOutlook,
  type DayLabel,
} from '@epa/core';
import { Icon, StarIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ON_INK, Radii, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

// Couleurs de score alignées sur la sémantique des badges d'effort :
// vert = allez-y, ambre = correct, rouge balisage = à éviter.
// fixe : couleur sémantique météo (échelle de score, identique clair/sombre).
const SCORE_COLORS: Record<DayLabel, string> = {
  ideal: '#2e7d46',
  correct: '#b26a00',
  defavorable: '#c0331b',
};

const weekdayFormat = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' });

function dayLabel(date: string): string {
  const d = new Date(`${date}T12:00`);
  return `${weekdayFormat.format(d)} ${d.getDate()}`;
}

interface Props {
  daily: DailyOutlook[];
  durationEstMin?: number | null;
}

/**
 * Fenêtres météo « quand partir » : les 7 prochains jours notés pour la
 * randonnée. Chaque jour est sélectionnable — le détail (temps, températures,
 * pluie, vent, coucher du soleil) et l'heure limite de départ s'affichent
 * pour le jour choisi. Gating par le flag `weather_windows` (tous en V1).
 */
export function WeatherWindows({ daily, durationEstMin }: Props) {
  const theme = useTheme();
  const [selectedIndex, setSelectedIndex] = useState(0);

  if (!hasFeature(defaultEntitlements(), 'weather_windows') || daily.length === 0) {
    return null;
  }

  const scores = scoreDays(daily);
  const best = scores.reduce((a, b) => (b.score > a.score ? b : a));
  const selected = daily[Math.min(selectedIndex, daily.length - 1)];
  const selectedScore = scores[Math.min(selectedIndex, scores.length - 1)];
  const selectedDayWord =
    selectedIndex === 0 ? t('trail.today') : dayLabel(selected.date);
  const departure =
    durationEstMin != null && selected.sunset
      ? latestDeparture(durationEstMin, selected.sunset)
      : null;
  const info = weatherCodeInfo(selected.weatherCode);

  return (
    <ThemedView
      type="backgroundElement"
      style={[styles.card, { borderColor: theme.contour }]}
      testID="weather-windows">
      <ThemedText type="subtitle">{t('trail.whenToGo')}</ThemedText>

      <View style={styles.days}>
        {scores.map((s, i) => {
          const color = SCORE_COLORS[s.label];
          const isSelected = i === selectedIndex;
          const isBest = s.date === best.date;
          return (
            <Pressable
              key={s.date}
              onPress={() => setSelectedIndex(i)}
              testID={`weather-day-${i}`}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${dayLabel(s.date)} : ${t(`trail.dayScores.${s.label}`)}`}
              style={[
                styles.day,
                isSelected
                  ? { backgroundColor: color, borderColor: color }
                  : { backgroundColor: `${color}22`, borderColor: color },
              ]}>
              <View style={styles.dayLabel}>
                {/* Étoile sur le meilleur jour de la fenêtre. */}
                {isBest && (
                  <StarIcon size={11} color={isSelected ? ON_INK : color} />
                )}
                <ThemedText
                  type="small"
                  style={isSelected ? styles.dayTextSelected : { color }}>
                  {dayLabel(s.date)}
                </ThemedText>
              </View>
            </Pressable>
          );
        })}
      </View>

      {/* Détail du jour sélectionné. */}
      <View style={[styles.detail, { borderColor: theme.contour }]} testID="weather-day-detail">
        <View style={styles.detailLine}>
          <Icon name={info.icon} size={16} color={theme.text} />
          <ThemedText type="small" style={styles.detailText}>
            {info.label} · {Math.round(selected.temperatureMinC)}° /{' '}
            {Math.round(selected.temperatureMaxC)}° ·{' '}
            {t('trail.rainChance', { percent: selected.precipitationProbability })} ·{' '}
            {t('trail.windMax', { speed: Math.round(selected.windSpeedMaxKmh) })}
            {selected.sunset
              ? ` · ${t('trail.sunsetAt', { time: selected.sunset.slice(11, 16) })}`
              : ''}
          </ThemedText>
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          {t(`trail.dayScores.${selectedScore.label}`)} —{' '}
          {t('trail.bestDay', { day: dayLabel(best.date) })}
        </ThemedText>
        {durationEstMin != null && (
          <ThemedText type="small" themeColor="textSecondary" testID="latest-departure">
            {departure
              ? t('trail.departBefore', { day: selectedDayWord, time: departure })
              : t('trail.departTooLong', { day: selectedDayWord })}
          </ThemedText>
        )}
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  days: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.one,
  },
  day: {
    borderRadius: Radii.pill,
    borderWidth: 1,
    paddingHorizontal: Spacing.two,
    paddingVertical: 4,
  },
  dayLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  detailLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  detailText: {
    // Le texte doit pouvoir passer à la ligne sous l'icône, pas la pousser.
    flex: 1,
  },
  dayTextSelected: {
    // Texte sur pastille remplie d'une couleur de score pleine → ON_INK.
    color: ON_INK,
  },
  detail: {
    borderTopWidth: 1,
    paddingTop: Spacing.two,
    gap: 4,
  },
});
