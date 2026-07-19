import { ScrollView, StyleSheet, View } from 'react-native';

import { nextWeatherChange, type HourlyPoint } from '@epa/core';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';
import { weatherCodeLabel } from '@/lib/weather';

interface Props {
  hourly: HourlyPoint[];
}

/** « 2026-07-11T15:00 » → « 15 h ». */
function hourLabel(time: string): string {
  const h = time.slice(11, 13);
  return `${Number(h)} h`;
}

/**
 * Frise des prochaines heures (jusqu'à 24) : température, temps, pluie —
 * précédée de la synthèse du prochain changement de comportement météo.
 */
export function WeatherTimeline({ hourly }: Props) {
  const theme = useTheme();
  if (hourly.length === 0) return null;

  const change = nextWeatherChange(hourly);

  return (
    <View style={styles.container} testID="weather-timeline">
      <ThemedText type="small" themeColor="textSecondary">
        {change
          ? t(`trail.weatherChange.${change.kind}`, { time: hourLabel(change.time) })
          : t('trail.weatherChange.none')}
      </ThemedText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.hours}>
          {hourly.map((p) => {
            const wet = p.precipitationProbability >= 30;
            return (
              <View
                key={p.time}
                style={[styles.hour, { borderColor: theme.contour }]}>
                <ThemedText type="small" themeColor="textSecondary">
                  {hourLabel(p.time)}
                </ThemedText>
                <ThemedText style={styles.emoji}>
                  {weatherCodeLabel(p.weatherCode).emoji}
                </ThemedText>
                <ThemedText type="smallBold">{Math.round(p.temperatureC)}°</ThemedText>
                <ThemedText
                  type="small"
                  style={wet ? styles.wet : styles.dryPlaceholder}>
                  {wet ? `💧${p.precipitationProbability}%` : ' '}
                </ThemedText>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 8,
  },
  hours: {
    flexDirection: 'row',
    gap: 8,
  },
  hour: {
    alignItems: 'center',
    gap: 2,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minWidth: 56,
  },
  emoji: {
    fontSize: 18,
    lineHeight: 24,
  },
  wet: {
    // fixe : couleur sémantique météo (pluie).
    color: '#208AEF',
  },
  dryPlaceholder: {
    opacity: 0,
  },
});
