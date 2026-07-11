import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { computeStages, pointAtM, suggestCuts } from '@epa/core';
import { DateField } from '@/components/date-field';
import { CutPicker } from '@/components/cut-picker';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TrailMap, MapMarker } from '@/components/trail-map';
import { TripStages } from '@/components/trip-stages';
import { Button } from '@/components/ui/button';
import { Radii, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { toPolyline, useBivouacSpots, useTrail } from '@/features/trails/api';
import { createTrip } from '@/features/trips/api';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

const MAX_DAYS = 14;
const MAX_PEOPLE = 12;

/**
 * Création d'un trip multi-jours : jours/personnes/date, découpage suggéré
 * sur les spots bivouac (équilibré par durée DIN33466) et ajustable nuit
 * par nuit, aperçu carte + étapes.
 */
export default function NewTripScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const theme = useTheme();
  const sessionStatus = useSession((s) => s.status);
  const { data: trail } = useTrail(slug);
  const spots = useBivouacSpots(slug);

  const [days, setDays] = useState(2);
  const [people, setPeople] = useState(1);
  const [startDate, setStartDate] = useState('');
  const [cuts, setCuts] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(false);

  const line = useMemo(() => (trail ? toPolyline(trail.geometry) : []), [trail]);
  const profile = (trail?.elevationProfile ?? []) as [number, number][];

  // Nouveau nombre de jours → on repart du découpage suggéré.
  useEffect(() => {
    if (!trail) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCuts(suggestCuts(profile, trail.lengthM, spots.data ?? [], days));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, trail, spots.data]);

  const stages = useMemo(
    () =>
      trail ? computeStages(profile, trail.lengthM, spots.data ?? [], cuts) : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [trail, spots.data, cuts],
  );

  const submit = async () => {
    if (!trail || submitting) return;
    setSubmitting(true);
    setSubmitError(false);
    const created = await createTrip({
      trailId: trail.id,
      days,
      partySize: people,
      ...(startDate ? { startDate } : {}),
      cuts,
    });
    setSubmitting(false);
    if (created) {
      router.replace(`/trip/${created.id}`);
    } else {
      setSubmitError(true);
    }
  };

  if (!trail) {
    return (
      <ThemedView style={styles.loader}>
        <ActivityIndicator />
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: t('trips.newTitle'), headerBackTitle: '' }} />
      <ScrollView contentContainerStyle={styles.content}>
        <ThemedText type="title">{trail.name}</ThemedText>

        {sessionStatus !== 'signedIn' ? (
          <View style={styles.messageBox}>
            <ThemedText style={styles.centered}>{t('trips.signedOut')}</ThemedText>
            <Button
              label={t('auth.login')}
              onPress={() => router.push('/login')}
              testID="trip-new-login"
            />
          </View>
        ) : (
          <>
            <View style={styles.steppersRow}>
              <Stepper
                label={t('trips.days')}
                value={days}
                min={1}
                max={MAX_DAYS}
                onChange={setDays}
                testID="trip-days"
              />
              <Stepper
                label={t('trips.people')}
                value={people}
                min={1}
                max={MAX_PEOPLE}
                onChange={setPeople}
                testID="trip-people"
              />
            </View>

            <DateField
              label={t('trips.startDate')}
              value={startDate}
              onChange={setStartDate}
              testID="trip-start-date"
            />

            {cuts.length > 0 && (
              <View style={styles.cutsBlock}>
                <ThemedText type="smallBold" themeColor="textSecondary" style={styles.blockTitle}>
                  {t('trips.moveCut')}
                </ThemedText>
                {cuts.map((_, i) => (
                  <CutPicker
                    key={i}
                    index={i}
                    cuts={cuts}
                    spots={spots.data ?? []}
                    lengthM={trail.lengthM}
                    onChange={setCuts}
                  />
                ))}
              </View>
            )}

            <View style={styles.mapFrame}>
              <TrailMap line={line}>
                <>
                  {cuts.map((cut, i) => {
                    const p = pointAtM(line, cut);
                    if (!p) return null;
                    return (
                      <MapMarker key={`cut-${i}`} lngLat={[p.lng, p.lat]}>
                        <Pressable>
                          <ThemedText style={styles.cutMarker}>⛺</ThemedText>
                        </Pressable>
                      </MapMarker>
                    );
                  })}
                </>
              </TrailMap>
            </View>

            <TripStages stages={stages} />

            {submitError && (
              <ThemedText style={{ color: theme.blaze }}>
                {t('trips.createError')}
              </ThemedText>
            )}
            <Button
              label={t('trips.create')}
              fullWidth
              loading={submitting}
              onPress={submit}
              testID="trip-create"
            />
          </>
        )}
      </ScrollView>
    </ThemedView>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
  testID,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  testID: string;
}) {
  const theme = useTheme();
  const button = (enabled: boolean) => [
    styles.stepButton,
    { borderColor: theme.contour },
    !enabled && styles.stepDisabled,
  ];
  return (
    <View style={styles.stepper}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <View style={styles.stepperRow}>
        <Pressable
          onPress={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          testID={`${testID}-minus`}
          accessibilityRole="button"
          style={button(value > min)}>
          <ThemedText>−</ThemedText>
        </Pressable>
        <ThemedText type="subtitle" testID={`${testID}-value`} style={styles.stepValue}>
          {value}
        </ThemedText>
        <Pressable
          onPress={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          testID={`${testID}-plus`}
          accessibilityRole="button"
          style={button(value < max)}>
          <ThemedText>＋</ThemedText>
        </Pressable>
      </View>
    </View>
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
  content: {
    padding: Spacing.four,
    gap: Spacing.four,
  },
  messageBox: {
    marginTop: Spacing.six,
    gap: Spacing.three,
    alignItems: 'center',
  },
  centered: {
    textAlign: 'center',
  },
  steppersRow: {
    flexDirection: 'row',
    gap: Spacing.six,
  },
  stepper: {
    gap: Spacing.one,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  stepButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDisabled: {
    opacity: 0.3,
  },
  stepValue: {
    minWidth: 28,
    textAlign: 'center',
  },
  cutsBlock: {
    gap: Spacing.two,
  },
  blockTitle: {
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  mapFrame: {
    height: 260,
    borderRadius: Radii.card,
    overflow: 'hidden',
  },
  cutMarker: {
    fontSize: 22,
  },
});
