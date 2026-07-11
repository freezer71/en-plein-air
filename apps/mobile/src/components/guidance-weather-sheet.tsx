import { Modal, ScrollView, StyleSheet, View } from 'react-native';

import {
  daylightLeftMin,
  formatDistanceM,
  formatDurationMin,
  nextBivouacSpot,
  weatherCodeInfo,
} from '@epa/core';
import { Button } from '@/components/ui/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { WeatherChart } from '@/components/weather-chart';
import { WeatherTimeline } from '@/components/weather-timeline';
import { Radii, Spacing } from '@/constants/theme';
import type { BivouacSpot, Forecast, TrailPoi } from '@/features/trails/api';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

interface Props {
  visible: boolean;
  onClose: () => void;
  weather: Forecast | null;
  spots: BivouacSpot[] | null;
  /** POI OSM du sentier (points d'eau, aires de bivouac). */
  pois: TrailPoi[] | null;
  /** Distance parcourue le long du tracé (null tant que pas de fix GPS). */
  traveledM: number | null;
  /** Heure courante « YYYY-MM-DDTHH:MM » — injectable pour les tests. */
  now?: string;
}

/** Heures entières écoulées depuis un horodatage ISO (fraîcheur météo). */
function hoursSince(fetchedAt: string): number {
  return Math.floor((Date.now() - new Date(fetchedAt).getTime()) / 3_600_000);
}

function localNow(): string {
  const d = new Date();
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Panneau « Météo & bivouac » du guidage : météo actuelle, jour restant
 * avant le coucher du soleil, prochain spot de bivouac suggéré devant soi,
 * et les prochaines heures (graphe + frise).
 */
export function GuidanceWeatherSheet({
  visible,
  onClose,
  weather,
  spots,
  pois,
  traveledM,
  now = localNow(),
}: Props) {
  const theme = useTheme();

  const current = weather?.current;
  const info = current ? weatherCodeInfo(current.weatherCode) : null;
  const daylight = weather?.sunset
    ? daylightLeftMin(now, weather.sunset, weather.sunrise)
    : null;
  const nightSoon = daylight != null && daylight > 0 && daylight < 60;
  const nextSpot =
    traveledM != null && spots?.length ? nextBivouacSpot(traveledM, spots) : null;
  const waterPois = pois?.filter((p) => p.kind === 'water') ?? [];
  const nextWater =
    traveledM != null && waterPois.length
      ? nextBivouacSpot(traveledM, waterPois)
      : null;
  const weatherAgeH = weather ? hoursSince(weather.fetchedAt) : 0;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}>
      <ThemedView style={styles.container} testID="guidance-weather-sheet">
        <View style={styles.header}>
          <ThemedText type="subtitle">{t('outing.panelTitle')}</ThemedText>
          <Button
            label={t('outing.close')}
            variant="ghost"
            size="sm"
            onPress={onClose}
            testID="guidance-weather-close"
          />
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          {current && info && (
            <ThemedText>
              {info.emoji} {Math.round(current.temperatureC)}°C · {info.label} ·{' '}
              {Math.round(current.windSpeedKmh)} km/h
            </ThemedText>
          )}

          {weather?.sunset && daylight != null && (
            <ThemedText
              testID="daylight-left"
              style={nightSoon || daylight === 0 ? { color: theme.blaze } : undefined}>
              🌄 {t('trail.sunset')} : {weather.sunset.slice(11, 16)}
              {daylight > 0
                ? ` · ${t('outing.daylight', { left: formatDurationMin(daylight) })}`
                : ` · ${t('outing.nightFallen')}`}
            </ThemedText>
          )}

          {traveledM != null && (spots?.length ?? 0) > 0 && (
            <View
              style={[styles.spotCard, { borderColor: theme.contour }]}
              testID="next-bivouac-spot">
              {nextSpot ? (
                <ThemedText type="small">
                  {t('outing.nextSpot', {
                    distance: formatDistanceM(nextSpot.alongM - traveledM),
                  })}
                  {nextSpot.waterDistM != null
                    ? ` (${t('outing.nextSpotWater', { distance: formatDistanceM(nextSpot.waterDistM) })})`
                    : ''}
                </ThemedText>
              ) : (
                <ThemedText type="small" themeColor="textSecondary">
                  {t('outing.noNextSpot')}
                </ThemedText>
              )}
              {nextWater && (
                <ThemedText type="small" testID="next-water">
                  {t('outing.nextWater', {
                    distance: formatDistanceM(nextWater.alongM - traveledM),
                  })}
                  {nextWater.potable === true
                    ? ` (${t('trail.waterPotable').toLowerCase()})`
                    : ` (${t('trail.waterUntreated').toLowerCase()})`}
                </ThemedText>
              )}
            </View>
          )}

          {(weather?.hourly?.length ?? 0) > 0 && (
            <>
              <WeatherChart hourly={weather!.hourly} />
              <WeatherTimeline hourly={weather!.hourly} />
            </>
          )}

          {weatherAgeH >= 1 && (
            <ThemedText type="small" themeColor="textSecondary">
              {t('safety.weatherAge', { hours: weatherAgeH })}
            </ThemedText>
          )}
        </ScrollView>
      </ThemedView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.two,
  },
  content: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.five,
    gap: Spacing.three,
  },
  spotCard: {
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.three,
  },
});
