import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';

import {
  buildChecklist,
  computeProvisions,
  computeStages,
  formatDurationMin,
  formatKgValue,
  weatherForChecklist,
  type PackZone,
} from '@epa/core';
import { ChecklistView } from '@/components/checklist-view';
import { CutPicker } from '@/components/cut-picker';
import { CheckIcon } from '@/components/icons';
import { OfflineBanner } from '@/components/offline-banner';
import { PackDiagram } from '@/components/pack-diagram';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TripStages } from '@/components/trip-stages';
import { Button } from '@/components/ui/button';
import { Spacing } from '@/constants/theme';
import {
  toPolyline,
  useBivouacSpots,
  useTrail,
  useTrailPois,
  useWeather,
} from '@/features/trails/api';
import { deleteTrip, updateTrip, useTripDetail } from '@/features/trips/api';
import { useChecklistState } from '@/features/trips/use-checklist-state';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

/**
 * Détail d'un trip : étapes journalières, coupures ajustables, checklist
 * illustrée adaptée (durée, personnes, météo de la fenêtre) et provisions.
 */
export default function TripDetailScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const trip = useTripDetail(id);
  const slug = trip.data?.trail.slug ?? '';
  const { data: trail } = useTrail(slug);
  const spots = useBivouacSpots(slug);
  const pois = useTrailPois(slug);

  const line = useMemo(() => (trail ? toPolyline(trail.geometry) : []), [trail]);
  const profile = (trail?.elevationProfile ?? []) as [number, number][];
  const start = line[0];
  const weather = useWeather(
    start ? Math.round(start.lat * 100) / 100 : undefined,
    start ? Math.round(start.lng * 100) / 100 : undefined,
  );

  const [cuts, setCuts] = useState<number[] | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (trip.data) setCuts(trip.data.cuts);
  }, [trip.data]);

  const days = trip.data?.days ?? 1;
  const people = trip.data?.partySize ?? 1;

  const stages = useMemo(
    () =>
      trail && cuts
        ? computeStages(profile, trail.lengthM, spots.data ?? [], cuts)
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [trail, spots.data, cuts],
  );

  const checklistWeather = useMemo(
    () =>
      weather.data
        ? weatherForChecklist(weather.data.daily, trip.data?.startDate, days)
        : undefined,
    [weather.data, trip.data?.startDate, days],
  );
  const sections = useMemo(
    () => buildChecklist({ days, people, weather: checklistWeather }),
    [days, people, checklistWeather],
  );
  const { checkedIds, toggle, pending } = useChecklistState(trip.data);
  const [zone, setZone] = useState<PackZone | null>(null);

  const provisions = useMemo(() => computeProvisions(days, people), [days, people]);
  const waterCount = (pois.data ?? []).filter((p) => p.kind === 'water').length;
  const totalItems = sections.reduce((sum, s) => sum + s.items.length, 0);

  const onCutsChange = (next: number[]) => {
    setCuts(next);
    void updateTrip(id, { cuts: next });
  };

  const confirmDelete = () => {
    Alert.alert(t('trips.confirmDelete'), '', [
      { text: t('checkpoints.cancel'), style: 'cancel' },
      {
        // « Supprimer » court : distinct du bouton de page (ciblage Maestro).
        text: t('checkpoints.delete'),
        style: 'destructive',
        onPress: () => {
          void (async () => {
            // On ne navigue qu'après confirmation serveur : hors ligne, la
            // suppression échoue et le trip ne doit pas « disparaître » de la
            // liste pour réapparaître au prochain chargement.
            const ok = await deleteTrip(id);
            if (ok) {
              router.replace('/trips');
            } else {
              Alert.alert(t('auth.errors.unknown'));
            }
          })();
        },
      },
    ]);
  };

  if (!trip.data) {
    return (
      <ThemedView style={styles.loader}>
        {trip.error ? (
          <View style={styles.errorBox} testID="trip-error">
            <ThemedText>{t('trips.loadError')}</ThemedText>
            <Button
              label={t('trails.retry')}
              variant="secondary"
              onPress={trip.reload}
              testID="trip-retry"
            />
          </View>
        ) : (
          <ActivityIndicator />
        )}
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen
        options={{ title: trip.data.trail.name, headerBackTitle: '' }}
      />
      <ScrollView contentContainerStyle={styles.content} testID="trip-detail">
        <OfflineBanner stale={trip.stale} storedAt={trip.storedAt} />
        <ThemedText type="title">{trip.data.trail.name}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {t('trips.dayCount', { count: days })}
          {'  ·  '}
          {t('trips.peopleCount', { count: people })}
          {trip.data.trail.durationEstMin != null &&
            `  ·  ${formatDurationMin(trip.data.trail.durationEstMin)}`}
          {trip.data.startDate
            ? `\n${t('trips.departOn', { date: trip.data.startDate })}`
            : ''}
        </ThemedText>

        {pending && (
          <View style={styles.syncRow} testID="trip-sync-pending">
            <CheckIcon size={14} color={theme.textSecondary} />
            <ThemedText type="small" themeColor="textSecondary" style={styles.syncText}>
              {t('trips.syncPending')}
            </ThemedText>
          </View>
        )}

        <TripStages stages={stages} />

        {cuts && cuts.length > 0 && (
          <View style={styles.block}>
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.blockTitle}>
              {t('trips.moveCut')}
            </ThemedText>
            {cuts.map((_, i) => (
              <CutPicker
                key={i}
                index={i}
                cuts={cuts}
                spots={spots.data ?? []}
                lengthM={trip.data!.trail.lengthM}
                onChange={onCutsChange}
              />
            ))}
          </View>
        )}

        <View style={styles.block}>
          <View style={styles.checklistHeader}>
            <ThemedText type="subtitle">{t('checklist.title')}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary" testID="checklist-progress">
              {t('checklist.progress', { done: checkedIds.length, total: totalItems })}
            </ThemedText>
          </View>
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.blockTitle}>
            {t('checklist.packTitle')}
          </ThemedText>
          <PackDiagram selectedZone={zone} onZonePress={setZone} />
          <ChecklistView
            sections={sections}
            checkedIds={checkedIds}
            onToggle={toggle}
            highlightZone={zone}
          />
        </View>

        <View style={styles.block}>
          <ThemedText type="subtitle">{t('provisions.title')}</ThemedText>
          {provisions.lines.map((lineItem) => (
            <View key={lineItem.id} style={styles.provisionRow}>
              <ThemedText>{t(`provisions.lines.${lineItem.id}`)}</ThemedText>
              <ThemedText themeColor="textSecondary">
                {t('provisions.line', {
                  count: lineItem.count,
                  grams: lineItem.gramsPerUnit,
                })}
              </ThemedText>
            </View>
          ))}
          <ThemedText type="smallBold" testID="provisions-total">
            {t('provisions.total', {
              kg: formatKgValue(provisions.totalGrams),
              people,
              days,
            })}
            {'  '}
            <ThemedText type="small" themeColor="textSecondary">
              {t('provisions.perPersonDay', { grams: provisions.gramsPerPersonDay })}
            </ThemedText>
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {waterCount > 0 ? `${t('provisions.waterPoints', { count: waterCount })}\n` : ''}
            {t('provisions.water')}
          </ThemedText>
        </View>

        <Button
          label={t('trips.delete')}
          variant="danger"
          fullWidth
          onPress={confirmDelete}
          testID="trip-delete"
        />
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  loader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBox: {
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
  },
  content: {
    padding: Spacing.four,
    gap: Spacing.four,
  },
  block: {
    gap: Spacing.two,
  },
  syncRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  syncText: {
    flex: 1,
  },
  blockTitle: {
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  checklistHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  provisionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
});
