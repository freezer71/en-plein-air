import * as FileSystem from 'expo-file-system';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { defaultEntitlements, formatDistanceM, formatDurationMin, hasFeature } from '@epa/core';
import { EffortBadge } from '@/components/effort-badge';
import { Button } from '@/components/ui/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MapMarker, TrailMap } from '@/components/trail-map';
import { WeatherChart } from '@/components/weather-chart';
import { WeatherTimeline } from '@/components/weather-timeline';
import { WeatherWindows } from '@/components/weather-windows';
import { Fonts, INK_SOLID, Radii, Spacing } from '@/constants/theme';
import { BASE_URL, getAccessToken, useSession } from '@/features/auth/session';
import {
  addCheckpoint,
  removeCheckpoint,
  setTrailSaved,
  toPolyline,
  useBivouacSpots,
  useCheckpoints,
  useSavedTrailIds,
  useTrail,
  useTrailPois,
  useWeather,
  type CheckpointKind,
} from '@/features/trails/api';
import { deleteUserTrail, setUserTrailVisibility } from '@/features/user-trails/api';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';
import { weatherCodeLabel } from '@/lib/weather';

const KINDS: CheckpointKind[] = ['bivouac', 'eau', 'ravitaillement', 'repos', 'vue', 'autre'];
const KIND_EMOJI: Record<CheckpointKind, string> = {
  bivouac: '⛺',
  eau: '💧',
  ravitaillement: '🥖',
  repos: '💤',
  vue: '🌄',
  autre: '📍',
};

export default function TrailDetailScreen() {
  const theme = useTheme();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { data: trail, loading, stale, storedAt, reload: reloadTrail } = useTrail(slug);
  const sessionStatus = useSession((s) => s.status);
  const signedIn = sessionStatus === 'signedIn';
  const user = useSession((s) => s.user);
  const isOwner = trail?.ownerId != null && trail.ownerId === user?.id;
  const [ownerBusy, setOwnerBusy] = useState(false);

  const line = useMemo(
    () => (trail ? toPolyline(trail.geometry) : []),
    [trail],
  );
  const mid = line[Math.floor(line.length / 2)];
  const elevation = trail?.elevationProfile?.[0]?.[1];
  const { data: weather } = useWeather(
    mid?.lat,
    mid?.lng,
    elevation != null ? Math.round(elevation) : undefined,
  );

  const { data: savedIds, reload: reloadSaved } = useSavedTrailIds(signedIn);
  const savedSet = useMemo(() => new Set(savedIds ?? []), [savedIds]);
  const isSaved = trail != null && savedIds != null && savedSet.has(trail.id);
  const [saving, setSaving] = useState(false);

  // Checkpoints personnels + spots bivouac suggérés + POI OSM (eau, camp).
  const spots = useBivouacSpots(slug);
  const pois = useTrailPois(slug);
  const checkpoints = useCheckpoints(slug, signedIn);
  const waterCount = pois.data?.filter((p) => p.kind === 'water').length ?? 0;
  const campCount = pois.data?.filter((p) => p.kind === 'camp').length ?? 0;
  const [draft, setDraft] = useState<{ lat: number; lng: number } | null>(null);
  const [draftKind, setDraftKind] = useState<CheckpointKind>('bivouac');
  const [draftName, setDraftName] = useState('');
  const [busy, setBusy] = useState(false);

  const toggleSave = async () => {
    if (!trail) return;
    if (!signedIn) {
      router.push('/login');
      return;
    }
    setSaving(true);
    await setTrailSaved(trail.id, !isSaved);
    reloadSaved();
    setSaving(false);
  };

  const saveDraft = async () => {
    if (!draft || !trail) return;
    setBusy(true);
    const created = await addCheckpoint(slug, draftKind, draftName.trim(), draft.lat, draft.lng);
    setBusy(false);
    if (created) {
      setDraft(null);
      setDraftName('');
      checkpoints.reload();
    }
  };

  const deleteCheckpoint = async (id: string) => {
    setBusy(true);
    await removeCheckpoint(id);
    setBusy(false);
    checkpoints.reload();
  };

  const [exporting, setExporting] = useState(false);
  const exportGpx = async () => {
    if (!trail) return;
    setExporting(true);
    try {
      const destination = new FileSystem.File(FileSystem.Paths.cache, `${trail.slug}.gpx`);
      if (destination.exists) destination.delete();
      // Le téléchargement ne passe pas par le client typé : on signe la
      // requête à la main, sinon l'export d'une trace privée échoue (404).
      const token = getAccessToken();
      const file = await FileSystem.File.downloadFileAsync(
        `${BASE_URL}/trails/${trail.slug}/gpx`,
        destination,
        token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
      );
      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/gpx+xml',
        UTI: 'com.topografix.gpx',
        dialogTitle: trail.name,
      });
    } catch {
      // Partage annulé ou téléchargement impossible : rien à faire.
    } finally {
      setExporting(false);
    }
  };

  const toggleVisibility = async () => {
    if (!trail) return;
    const next = trail.visibility === 'public' ? 'private' : 'public';
    setOwnerBusy(true);
    const ok = await setUserTrailVisibility(trail.id, next);
    setOwnerBusy(false);
    if (ok) reloadTrail();
  };

  const confirmDelete = () => {
    if (!trail) return;
    Alert.alert(
      t('userTrails.deleteConfirmTitle'),
      t('userTrails.deleteConfirmMessage'),
      [
        { text: t('userTrails.cancel'), style: 'cancel' },
        {
          text: t('userTrails.delete'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setOwnerBusy(true);
              const ok = await deleteUserTrail(trail.id);
              setOwnerBusy(false);
              if (ok) router.replace('/mes-traces');
            })();
          },
        },
      ],
    );
  };

  if (!trail) {
    return (
      <ThemedView style={styles.loader}>
        {loading ? (
          <ActivityIndicator />
        ) : (
          // Slug introuvable (404) ou réseau coupé sans cache : on ne laisse
          // pas tourner un spinner à l'infini, on propose de réessayer.
          <View style={styles.errorBox} testID="trail-error">
            <ThemedText>{t('trails.loadError')}</ThemedText>
            <Button
              label={t('trails.retry')}
              variant="secondary"
              onPress={reloadTrail}
              testID="trail-retry"
            />
          </View>
        )}
      </ThemedView>
    );
  }

  const w = weather?.current;
  const wLabel = w ? weatherCodeLabel(w.weatherCode) : null;

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: trail.name }} />
      <View style={styles.mapContainer}>
        <TrailMap
          line={line}
          onLongPress={signedIn ? (lngLat) => setDraft(lngLat) : undefined}>
          {(spots.data ?? []).map((spot, i) => (
            <MapMarker key={`spot-${i}`} lngLat={[spot.lng, spot.lat]}>
              <View style={styles.spotMarker}>
                <ThemedText style={styles.markerEmoji}>⛺</ThemedText>
              </View>
            </MapMarker>
          ))}
          {(pois.data ?? []).map((poi, i) => (
            <MapMarker key={`poi-${i}`} lngLat={[poi.lng, poi.lat]}>
              <View
                style={
                  poi.kind === 'camp'
                    ? styles.campMarker
                    : poi.potable
                      ? styles.waterMarker
                      : styles.waterMarkerUntreated
                }>
                <ThemedText style={styles.markerEmoji}>
                  {poi.kind === 'camp' ? '🏕' : '💧'}
                </ThemedText>
              </View>
            </MapMarker>
          ))}
          {(checkpoints.data ?? []).map((cp) => (
            <MapMarker key={cp.id} lngLat={[cp.lng, cp.lat]}>
              <View style={[styles.checkpointMarker, { backgroundColor: theme.backgroundElement }]}>
                <ThemedText style={styles.markerEmoji}>
                  {KIND_EMOJI[cp.kind] ?? '📍'}
                </ThemedText>
              </View>
            </MapMarker>
          ))}
          {draft && (
            <MapMarker lngLat={[draft.lng, draft.lat]}>
              <View
                style={[
                  styles.draftMarker,
                  { borderColor: theme.blaze, backgroundColor: theme.backgroundElement },
                ]}>
                <ThemedText style={styles.markerEmoji}>{KIND_EMOJI[draftKind]}</ThemedText>
              </View>
            </MapMarker>
          )}
        </TrailMap>
      </View>

      {/* Formulaire de checkpoint, juste sous la carte après un appui long. */}
      {draft && (
        <ThemedView
          type="backgroundElement"
          style={[styles.draftForm, { borderColor: theme.contour }]}
          testID="checkpoint-draft">
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.kindChips}>
              {KINDS.map((kind) => (
                <Pressable
                  key={kind}
                  onPress={() => setDraftKind(kind)}
                  accessibilityState={{ selected: draftKind === kind }}
                  testID={`kind-${kind}`}
                  style={[
                    styles.kindChip,
                    draftKind === kind
                      ? { backgroundColor: INK_SOLID, borderColor: INK_SOLID }
                      : { backgroundColor: theme.background, borderColor: theme.contour },
                  ]}>
                  <ThemedText
                    type="small"
                    style={draftKind === kind ? styles.kindChipActive : undefined}
                    themeColor={draftKind === kind ? undefined : 'textSecondary'}>
                    {KIND_EMOJI[kind]} {t(`checkpoints.kinds.${kind}`)}
                  </ThemedText>
                </Pressable>
              ))}
            </View>
          </ScrollView>
          <View style={styles.draftRow}>
            <TextInput
              style={[
                styles.draftInput,
                { backgroundColor: theme.background, color: theme.text, borderColor: theme.contour },
              ]}
              placeholder={t('checkpoints.namePlaceholder')}
              placeholderTextColor={theme.textSecondary}
              value={draftName}
              onChangeText={setDraftName}
              testID="checkpoint-name"
            />
            <Button
              label={t('checkpoints.save')}
              size="sm"
              loading={busy}
              onPress={() => void saveDraft()}
              testID="checkpoint-save"
            />
            <Button
              label={t('checkpoints.cancel')}
              variant="ghost"
              size="sm"
              onPress={() => setDraft(null)}
            />
          </View>
        </ThemedView>
      )}

      <ScrollView style={styles.sheet} contentContainerStyle={styles.sheetContent}>
        {stale && (
          <ThemedText type="small" themeColor="textSecondary" testID="offline-banner">
            {t('app.offlineData', { age: formatDurationMin(minutesSince(storedAt)) })}
          </ThemedText>
        )}
        <ThemedText type="title">{trail.name}</ThemedText>
        <View style={styles.badgeRow}>
          {trail.effortLevel != null && <EffortBadge level={trail.effortLevel} />}
          {trail.ref && (
            <ThemedText type="small" themeColor="textSecondary">
              {t('trail.refLabel', { ref: trail.ref })}
            </ThemedText>
          )}
        </View>
        {trail.description ? (
          <ThemedText style={styles.description}>{trail.description}</ThemedText>
        ) : null}

        <View style={styles.statsRow}>
          <Stat label={t('trail.distance')} value={formatDistanceM(trail.lengthM)} />
          {trail.ascentM != null && <Stat label={t('trail.ascent')} value={`${trail.ascentM} m`} />}
          {trail.descentM != null && <Stat label={t('trail.descent')} value={`${trail.descentM} m`} />}
          {trail.durationEstMin != null && (
            <Stat label={t('trail.duration')} value={formatDurationMin(trail.durationEstMin)} />
          )}
        </View>

        {/* Checkpoints personnels et spots bivouac suggérés. */}
        <ThemedView
          type="backgroundElement"
          style={[styles.poiCard, { borderColor: theme.contour }]}>
          <ThemedText type="subtitle">{t('checkpoints.title')}</ThemedText>
          {(spots.data?.length ?? 0) > 0 && (
            <ThemedText type="small" themeColor="textSecondary">
              {t('checkpoints.suggested', { count: spots.data!.length })}
            </ThemedText>
          )}
          {waterCount + campCount > 0 && (
            <>
              <ThemedText type="small" themeColor="textSecondary" testID="poi-count">
                {t('trail.poiOnTrail', {
                  items: [
                    waterCount > 0 ? t('trail.poiWater', { count: waterCount }) : null,
                    campCount > 0 ? t('trail.poiCamp', { count: campCount }) : null,
                  ]
                    .filter(Boolean)
                    .join(' · '),
                })}
              </ThemedText>
              {waterCount > 0 && (
                <ThemedText type="small" themeColor="textSecondary">
                  {t('trail.waterDisclaimer')}
                </ThemedText>
              )}
            </>
          )}
          {!signedIn ? (
            <ThemedText type="small" themeColor="textSecondary">
              {t('checkpoints.signedOut')}
            </ThemedText>
          ) : (
            <>
              <ThemedText type="small" themeColor="textSecondary">
                {t('checkpoints.hint')}
              </ThemedText>
              {(checkpoints.data ?? []).map((cp) => (
                <View key={cp.id} style={[styles.poiRow, { borderColor: theme.contour }]}>
                  <ThemedText type="small" style={styles.poiRowLabel}>
                    {KIND_EMOJI[cp.kind] ?? '📍'}{' '}
                    {t(`checkpoints.kinds.${cp.kind}`)}
                    {cp.name ? ` — ${cp.name}` : ''}
                  </ThemedText>
                  <Pressable
                    onPress={() => void deleteCheckpoint(cp.id)}
                    disabled={busy}
                    hitSlop={8}
                    accessibilityLabel={t('checkpoints.deleteLabel', {
                      name: cp.name || t(`checkpoints.kinds.${cp.kind}`),
                    })}
                    testID={`checkpoint-delete-${cp.id}`}>
                    <ThemedText type="small" style={{ color: theme.blaze }}>
                      {t('checkpoints.delete')}
                    </ThemedText>
                  </Pressable>
                </View>
              ))}
            </>
          )}
        </ThemedView>

        {w && wLabel && (
          <ThemedView
            type="backgroundElement"
            style={[styles.weatherCard, { borderColor: theme.contour }]}>
            <ThemedText type="subtitle">{t('trail.weatherNow')}</ThemedText>
            <ThemedText>
              {wLabel.emoji} {Math.round(w.temperatureC)}°C · {wLabel.label} ·{' '}
              {Math.round(w.windSpeedKmh)} km/h
            </ThemedText>
            {weather?.sunset && (
              <ThemedText type="small">
                {t('trail.sunset')} : {weather.sunset.slice(11, 16)}
              </ThemedText>
            )}
            {(weather?.hourly?.length ?? 0) > 0 && (
              <>
                <WeatherChart hourly={weather!.hourly} />
                <WeatherTimeline hourly={weather!.hourly} />
              </>
            )}
          </ThemedView>
        )}

        {weather?.daily && (
          <WeatherWindows daily={weather.daily} durationEstMin={trail.durationEstMin} />
        )}

        <ThemedText type="small" themeColor="textSecondary">
          {t('trail.estimatedNote')}
        </ThemedText>

        <Button
          label={t('trail.start')}
          fullWidth
          onPress={() => router.push(`/sortie/${trail.slug}`)}
          testID="trail-start"
        />

        {hasFeature(defaultEntitlements(), 'multi_day_planning') && (
          <Button
            label={t('trips.plan')}
            variant="ink"
            fullWidth
            onPress={() => router.push(`/trip/nouveau?slug=${trail.slug}`)}
            testID="trail-plan-trip"
          />
        )}

        <Button
          label={isSaved ? t('trail.saved') : t('trail.save')}
          variant="secondary"
          fullWidth
          loading={saving}
          onPress={() => void toggleSave()}
          testID="trail-save"
        />

        <Button
          label={t('trail.exportGpx')}
          variant="ghost"
          fullWidth
          loading={exporting}
          onPress={() => void exportGpx()}
          testID="trail-export-gpx"
        />

        {isOwner && (
          <ThemedView
            type="backgroundElement"
            style={[styles.poiCard, { borderColor: theme.contour }]}
            testID="trail-owner-controls">
            <ThemedText type="small" themeColor="textSecondary">
              {trail.visibility === 'public'
                ? t('userTrails.publicHint')
                : t('userTrails.privateHint')}
            </ThemedText>
            <Button
              label={
                trail.visibility === 'public'
                  ? t('userTrails.makePrivate')
                  : t('userTrails.publish')
              }
              variant="ink"
              fullWidth
              loading={ownerBusy}
              onPress={() => void toggleVisibility()}
              testID="trail-toggle-visibility"
            />
            <Button
              label={t('userTrails.delete')}
              variant="ghost"
              fullWidth
              onPress={confirmDelete}
              testID="trail-delete"
            />
          </ThemedView>
        )}
      </ScrollView>
    </ThemedView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText type="subtitle">{value}</ThemedText>
    </View>
  );
}

/** Âge en minutes d'un horodatage de cache (0 si absent). */
function minutesSince(storedAt: number | null): number {
  return storedAt != null ? (Date.now() - storedAt) / 60000 : 0;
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
  mapContainer: {
    height: 260,
  },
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
  // Source sans garantie de potabilité : contour bleu, fond clair.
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
  checkpointMarker: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  draftMarker: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  markerEmoji: {
    fontSize: 13,
    lineHeight: 17,
  },
  draftForm: {
    borderBottomWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    gap: Spacing.two,
  },
  kindChips: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  kindChip: {
    borderRadius: Radii.pill,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: 6,
  },
  kindChipActive: {
    color: '#ffffff',
  },
  draftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  draftInput: {
    flex: 1,
    borderRadius: Radii.field,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: 8,
    fontFamily: Fonts.sans,
    fontSize: 14,
  },
  sheet: {
    flex: 1,
  },
  sheetContent: {
    padding: Spacing.four,
    gap: Spacing.three,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  description: {
    lineHeight: 22,
  },
  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.four,
  },
  stat: {
    gap: 2,
  },
  poiCard: {
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  poiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    borderTopWidth: 1,
    paddingTop: Spacing.two,
  },
  poiRowLabel: {
    flex: 1,
  },
  weatherCard: {
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.one,
  },
});
