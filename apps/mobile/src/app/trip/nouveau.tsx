import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';

import { computeStages, pointAtM, suggestCuts } from '@epa/core';
import { DateField } from '@/components/date-field';
import { CutPicker } from '@/components/cut-picker';
import { CampIcon, MinusIcon, PlusIcon, TentIcon, WaterIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TrailMap, MapMarker } from '@/components/trail-map';
import { TripStages } from '@/components/trip-stages';
import { Button } from '@/components/ui/button';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Radii, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { toPolyline, useBivouacSpots, useTrail, useTrailPois } from '@/features/trails/api';
import { createTrip } from '@/features/trips/api';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';
import { isBuiltWater } from '@/lib/poi';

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
  const pois = useTrailPois(slug);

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
        <ThemedText type="title" maxFontSizeMultiplier={1.4}>
          {trail.name}
        </ThemedText>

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
                  {/* POI eau/camp le long du tracé — mêmes marqueurs que la
                      fiche sentier, pour caler les coupures sur les points
                      d'eau. Dessinés avant les coupures pour rester dessous. */}
                  {(pois.data ?? []).map((poi, i) => (
                    <MapMarker key={`poi-${i}`} lngLat={[poi.lng, poi.lat]}>
                      <View
                        style={
                          poi.kind === 'camp'
                            ? styles.campMarker
                            : isBuiltWater(poi.nature)
                              ? styles.waterMarker
                              : styles.waterMarkerUntreated
                        }>
                        {poi.kind === 'camp' ? (
                          <CampIcon size={15} color="#ffffff" /* fixe : icône sur marqueur carte */ />
                        ) : (
                          // fixe : couleurs de marqueur carte (blanc sur pastille pleine, bleu sur eau non traitée)
                          <WaterIcon size={15} color={isBuiltWater(poi.nature) ? '#ffffff' : '#208AEF'} />
                        )}
                      </View>
                    </MapMarker>
                  ))}
                  {cuts.map((cut, i) => {
                    const p = pointAtM(line, cut);
                    if (!p) return null;
                    return (
                      <MapMarker key={`cut-${i}`} lngLat={[p.lng, p.lat]}>
                        <View style={styles.spotMarker}>
                          <TentIcon size={16} color="#ffffff" /* fixe : icône sur marqueur carte */ />
                        </View>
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
        <PressableScale
          onPress={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          haptic="selection"
          testID={`${testID}-minus`}
          accessibilityRole="button"
          accessibilityLabel={`${t('trips.decrease')} ${label.toLowerCase()}`}
          hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}>
          <View style={button(value > min)}>
            <MinusIcon size={18} color={theme.text} />
          </View>
        </PressableScale>
        <ThemedText type="subtitle" testID={`${testID}-value`} style={styles.stepValue}>
          {value}
        </ThemedText>
        <PressableScale
          onPress={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          haptic="selection"
          testID={`${testID}-plus`}
          accessibilityRole="button"
          accessibilityLabel={`${t('trips.increase')} ${label.toLowerCase()}`}
          hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}>
          <View style={button(value < max)}>
            <PlusIcon size={18} color={theme.text} />
          </View>
        </PressableScale>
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
  // fixe : pastille bivouac sur la carte, alignée sur le marqueur de la fiche sentier
  spotMarker: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#ffffff',
    backgroundColor: '#2e7d46',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // fixe : marqueurs POI carte, identiques à la fiche sentier
  waterMarker: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#ffffff',
    backgroundColor: '#208AEF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // fixe : marqueur carte, source sans garantie de potabilité (contour bleu, fond clair)
  waterMarkerUntreated: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#208AEF',
    backgroundColor: '#f6f3ea',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // fixe : marqueur bivouac autorisé (camp) sur la carte
  campMarker: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#ffffff',
    backgroundColor: '#b26a00',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
