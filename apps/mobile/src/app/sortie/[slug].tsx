import * as Location from 'expo-location';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  TrackMatcher,
  elapsedMs,
  elevationAtM,
  formatClock,
  formatDistanceM,
  isPaused,
  markerDistanceBearing,
  pauseTimer,
  resumeTimer,
  startTimer,
  type GuidanceState,
  type LatLng,
  type OutingMarker,
  type OutingTimer,
} from '@epa/core';
import { GuidanceWeatherSheet } from '@/components/guidance-weather-sheet';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { ThemedView } from '@/components/themed-view';
import { MapLine, MapMarker, TrailMap } from '@/components/trail-map';
import { Spacing } from '@/constants/theme';
import {
  clearActiveOuting,
  loadActiveOuting,
  saveActiveOuting,
} from '@/features/outing/active-outing';
import {
  toPolyline,
  useBivouacSpots,
  useTrail,
  useTrailPois,
  useWeather,
} from '@/features/trails/api';
import { t } from '@/lib/i18n';

/**
 * Écran de guidage (jalon 1, premier plan uniquement) : position GPS en
 * continu → TrackMatcher → flèche vers le tracé, écart et distance restante.
 * Le suivi écran éteint (background) arrive au jalon 4.
 */
export default function OutingScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { data: trail, loading: trailLoading, reload: reloadTrail } = useTrail(slug);

  const line = useMemo(
    () => (trail ? toPolyline(trail.geometry) : []),
    [trail],
  );
  const matcher = useMemo(
    () => (line.length >= 2 ? new TrackMatcher(line) : null),
    [line],
  );

  const [permissionDenied, setPermissionDenied] = useState(false);
  const [fix, setFix] = useState<LatLng | null>(null);
  const [guidance, setGuidance] = useState<GuidanceState | null>(null);
  const subscription = useRef<Location.LocationSubscription | null>(null);

  // Chrono de sortie : repris du disque si la même sortie était en cours
  // (l'app a pu être fermée), démarré sinon. La persistance n'a lieu qu'une
  // fois le sentier validé (voir plus bas) pour ne pas créer de sortie
  // fantôme sur un slug invalide.
  const [timer, setTimer] = useState<OutingTimer>(() => {
    const active = loadActiveOuting();
    if (active && active.slug === slug) return active.timer;
    return startTimer(Date.now());
  });
  // Marqueurs de sortie (« ma tente est ici ») : même fichier que le chrono,
  // donc même reprise après fermeture et même purge au « Terminer ».
  const [markers, setMarkers] = useState<OutingMarker[]>(() => {
    const active = loadActiveOuting();
    return active && active.slug === slug ? (active.markers ?? []) : [];
  });

  // Sortie active persistée seulement après validation du sentier : un slug
  // introuvable ne doit pas laisser une sortie sur disque (sinon reprise
  // fantôme + spinner infini au prochain démarrage à froid).
  const seededSlug = useRef<string | null>(null);
  useEffect(() => {
    if (!trail || seededSlug.current === slug) return;
    seededSlug.current = slug;
    const active = loadActiveOuting();
    if (!(active && active.slug === slug)) {
      saveActiveOuting({ slug, timer, markers });
    }
  }, [trail, slug, timer, markers]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);
  const togglePause = () => {
    const next = isPaused(timer)
      ? resumeTimer(timer, Date.now())
      : pauseTimer(timer, Date.now());
    setTimer(next);
    saveActiveOuting({ slug, timer: next, markers });
  };

  // Pose de marqueur et mode « retour au point » (balade autour du camp).
  const [markSheetOpen, setMarkSheetOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [returnTarget, setReturnTarget] = useState<OutingMarker | null>(null);

  const persistMarkers = (next: OutingMarker[]) => {
    setMarkers(next);
    saveActiveOuting({ slug, timer, markers: next });
  };

  const addMarker = (kind: OutingMarker['kind'], name: string) => {
    if (!fix) return;
    persistMarkers([...markers, newOutingMarker(kind, name, fix)]);
    setMarkSheetOpen(false);
    setCustomName('');
  };

  const removeMarker = (id: string) => {
    persistMarkers(markers.filter((m) => m.id !== id));
    setReturnTarget((target) => (target?.id === id ? null : target));
  };

  // Orientation : boussole (direction du téléphone) en priorité, sinon cap
  // GPS (direction de déplacement — seul disponible au simulateur), sinon
  // repli « relatif au nord ». Sert à la flèche ET au pointeur de position.
  const [heading, setHeading] = useState<number | null>(null);
  const [course, setCourse] = useState<number | null>(null);
  const orientation = heading ?? course;
  useEffect(() => {
    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;
    (async () => {
      try {
        sub = await Location.watchHeadingAsync((h) => {
          if (cancelled) return;
          const value = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
          // « Collant » : on ignore les lectures invalides plutôt que de
          // perdre l'orientation affichée.
          if (value >= 0) setHeading(value);
        });
      } catch {
        // Pas de boussole : la flèche reste relative au nord.
      }
    })();
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, []);

  // Panneau « Météo & bivouac » : météo au point du randonneur, arrondie
  // (~1 km et 50 m d'altitude) pour ne pas re-fetcher à chaque fix GPS.
  const [weatherOpen, setWeatherOpen] = useState(false);
  const traveledM =
    trail && guidance ? Math.max(0, trail.lengthM - guidance.remainingDistance) : null;
  const profile = (trail?.elevationProfile ?? null) as [number, number][] | null;
  const mid = line[Math.floor(line.length / 2)];
  const weatherLat = fix ? Math.round(fix.lat * 100) / 100 : mid?.lat;
  const weatherLng = fix ? Math.round(fix.lng * 100) / 100 : mid?.lng;
  const rawElevation = profile ? elevationAtM(profile, traveledM ?? 0) : null;
  const weatherElevation =
    rawElevation != null ? Math.round(rawElevation / 50) * 50 : undefined;
  const { data: weather } = useWeather(weatherLat, weatherLng, weatherElevation);
  const spots = useBivouacSpots(slug);
  const pois = useTrailPois(slug);

  useEffect(() => {
    if (!matcher) return;
    let cancelled = false;

    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (cancelled) return;
      if (status !== 'granted') {
        setPermissionDenied(true);
        return;
      }
      subscription.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: 1000,
          distanceInterval: 2,
        },
        (loc) => {
          const point = {
            lat: loc.coords.latitude,
            lng: loc.coords.longitude,
          };
          setFix(point);
          // Cap GPS (direction de déplacement) : -1 quand indisponible.
          // « Collant » : on garde la dernière direction connue à l'arrêt,
          // pour que le pointeur reste orienté.
          if (loc.coords.heading != null && loc.coords.heading >= 0) {
            setCourse(loc.coords.heading);
          }
          setGuidance(
            matcher.update({
              ...point,
              timestamp: loc.timestamp,
              accuracy: loc.coords.accuracy ?? 30,
            }),
          );
        },
      );
    })();

    return () => {
      cancelled = true;
      subscription.current?.remove();
      subscription.current = null;
    };
  }, [matcher]);

  if (!trail) {
    return (
      <ThemedView style={styles.loader}>
        {trailLoading ? (
          <ActivityIndicator />
        ) : (
          // Slug introuvable ou réseau coupé sans cache : plutôt qu'un spinner
          // infini, on informe et on propose de réessayer ou d'abandonner (ce
          // qui purge une éventuelle sortie fantôme restée sur disque).
          <View style={styles.errorBox} testID="outing-error">
            <ThemedText style={styles.alertText}>{t('trails.loadError')}</ThemedText>
            <Button
              label={t('trails.retry')}
              variant="secondary"
              fullWidth
              onPress={reloadTrail}
              testID="outing-retry"
            />
            <Button
              label={t('outing.finish')}
              variant="ghost"
              fullWidth
              onPress={() => {
                clearActiveOuting();
                router.back();
              }}
              testID="outing-abort"
            />
          </View>
        )}
      </ThemedView>
    );
  }
  if (!matcher) {
    return (
      <ThemedView style={styles.loader}>
        <ActivityIndicator />
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: trail.name, headerBackTitle: '' }} />

      <View style={styles.mapContainer}>
        <TrailMap line={line} userFix={fix} userCourse={orientation}>
          <>
            {markers.map((m) => (
              <MapMarker key={m.id} lngLat={[m.lng, m.lat]}>
                <Pressable
                  onPress={() => setReturnTarget(m)}
                  testID={`outing-marker-${m.kind}`}
                  accessibilityRole="button"
                  accessibilityLabel={m.name}>
                  <Text style={styles.markerEmoji}>{MARKER_EMOJI[m.kind]}</Text>
                </Pressable>
              </MapMarker>
            ))}
            {fix && returnTarget && (
              <MapLine
                id="return-to-marker"
                coordinates={[
                  [fix.lng, fix.lat],
                  [returnTarget.lng, returnTarget.lat],
                ]}
                color="#1e3a2b"
                dashed
              />
            )}
          </>
        </TrailMap>

        {/* Mode retour : bandeau distance vers le point marqué. */}
        {returnTarget && (
          <View style={styles.returnBanner} testID="return-banner">
            <ThemedText type="smallBold" style={styles.returnText} testID="return-distance">
              {MARKER_EMOJI[returnTarget.kind]}{' '}
              {t('outing.backToMarker', {
                name: returnTarget.name,
                distance: fix
                  ? formatDistanceM(markerDistanceBearing(fix, returnTarget).distanceM)
                  : '…',
              })}
            </ThemedText>
            <Pressable
              onPress={() => removeMarker(returnTarget.id)}
              testID="return-delete"
              accessibilityRole="button"
              accessibilityLabel={t('outing.deleteMarker')}
              style={styles.returnAction}>
              <Text style={styles.returnActionText}>🗑</Text>
            </Pressable>
            <Pressable
              onPress={() => setReturnTarget(null)}
              testID="return-close"
              accessibilityRole="button"
              accessibilityLabel={t('outing.stopReturn')}
              style={styles.returnAction}>
              <Text style={styles.returnActionText}>✕</Text>
            </Pressable>
          </View>
        )}

        {/* Panneau météo & bivouac, ouvert par la pilule en bas de carte. */}
        <Pressable
          onPress={() => setWeatherOpen(true)}
          testID="guidance-weather"
          accessibilityRole="button"
          accessibilityLabel={t('outing.panelTitle')}
          style={styles.weatherPill}>
          <Text style={styles.weatherPillText}>{t('outing.weatherButton')}</Text>
        </Pressable>

        {/* Poser un marqueur à la position GPS courante. */}
        {fix && (
          <Pressable
            onPress={() => setMarkSheetOpen(true)}
            testID="outing-mark"
            accessibilityRole="button"
            accessibilityLabel={t('outing.markTitle')}
            style={styles.markPill}>
            <Text style={styles.weatherPillText}>{t('outing.mark')}</Text>
          </Pressable>
        )}
      </View>

      <SafeAreaView edges={['bottom']} style={styles.panel}>
        {permissionDenied && (
          <View style={styles.permissionBox}>
            <ThemedText style={styles.alertText}>
              {t('outing.permissionDenied')}
            </ThemedText>
            <Button
              label={t('outing.openSettings')}
              variant="secondary"
              onPress={() => void Linking.openSettings()}
              testID="outing-open-settings"
            />
          </View>
        )}

        {!permissionDenied && !guidance && (
          <View style={styles.waitingRow}>
            <ActivityIndicator />
            <ThemedText>{t('outing.gpsWaiting')}</ThemedText>
          </View>
        )}

        {guidance && (
          <>
            {/* En mode retour, on s'écarte du sentier volontairement. */}
            {guidance.offTrack && !returnTarget && (
              <ThemedText style={styles.alertText} testID="outing-offtrack">
                ⚠️ {t('outing.offTrack')}
              </ThemedText>
            )}
            <View style={styles.statsRow}>
              <View style={styles.stat}>
                <ThemedText type="small" themeColor="textSecondary">
                  {t('outing.remaining')}
                </ThemedText>
                <ThemedText type="title" testID="outing-remaining">
                  {formatDistanceM(guidance.remainingDistance)}
                </ThemedText>
              </View>
              <View style={styles.stat}>
                <ThemedText type="small" themeColor="textSecondary">
                  {t('outing.offTrackDistance')}
                </ThemedText>
                <ThemedText type="title" testID="outing-crosstrack">
                  {formatDistanceM(guidance.crossTrackDistance)}
                </ThemedText>
              </View>
              <View style={styles.stat}>
                <ThemedText type="small" themeColor="textSecondary">
                  {t('outing.elapsed')}
                </ThemedText>
                <ThemedText
                  type="title"
                  testID="outing-elapsed"
                  themeColor={isPaused(timer) ? 'textSecondary' : undefined}>
                  {formatClock(elapsedMs(timer, nowMs))}
                </ThemedText>
              </View>
            </View>
          </>
        )}

        <Button
          label={isPaused(timer) ? t('outing.resume') : t('outing.pause')}
          variant="secondary"
          fullWidth
          onPress={togglePause}
          testID="outing-pause"
        />
        <Button
          label={t('outing.finish')}
          variant="danger"
          fullWidth
          onPress={() => {
            clearActiveOuting();
            router.back();
          }}
          testID="outing-finish"
        />
      </SafeAreaView>

      <GuidanceWeatherSheet
        visible={weatherOpen}
        onClose={() => setWeatherOpen(false)}
        weather={weather}
        spots={spots.data}
        pois={pois.data}
        traveledM={traveledM}
      />

      {/* Sheet de pose de marqueur : presets + nom libre. */}
      <Modal
        visible={markSheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setMarkSheetOpen(false)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setMarkSheetOpen(false)} />
        <ThemedView style={styles.sheet} testID="marker-sheet">
          <ThemedText type="subtitle">{t('outing.markTitle')}</ThemedText>
          {(['tente', 'amis', 'vue'] as const).map((kind) => (
            <Button
              key={kind}
              label={t(`outing.markerKinds.${kind}`)}
              variant="secondary"
              fullWidth
              onPress={() => addMarker(kind, t(`outing.markerPresets.${kind}`))}
              testID={`marker-kind-${kind}`}
            />
          ))}
          <View style={styles.customRow}>
            <TextInput
              value={customName}
              onChangeText={setCustomName}
              placeholder={t('outing.markerNamePlaceholder')}
              placeholderTextColor="#8a8474"
              style={styles.customInput}
              testID="marker-custom-name"
            />
            <Button
              label={t('outing.markerKinds.autre')}
              size="sm"
              onPress={() =>
                addMarker('autre', customName.trim() || t('outing.markerDefaultName'))
              }
              testID="marker-kind-autre"
            />
          </View>
          <Button
            label={t('outing.markerCancel')}
            variant="ghost"
            fullWidth
            onPress={() => setMarkSheetOpen(false)}
            testID="marker-cancel"
          />
        </ThemedView>
      </Modal>
    </ThemedView>
  );
}

const MARKER_EMOJI: Record<OutingMarker['kind'], string> = {
  tente: '⛺',
  amis: '👥',
  vue: '📷',
  autre: '📌',
};

/** Marqueur horodaté à la position courante (pose depuis la sheet). */
function newOutingMarker(
  kind: OutingMarker['kind'],
  name: string,
  fix: LatLng,
): OutingMarker {
  const now = Date.now();
  return { id: `${now}`, kind, name, lat: fix.lat, lng: fix.lng, createdAt: now };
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
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
  },
  mapContainer: {
    flex: 1,
  },
  // Pilule flottante sur la carte (toujours claire), comme MapStyleToggle —
  // posée au-dessus du logo MapLibre et de l'attribution.
  weatherPill: {
    position: 'absolute',
    bottom: 44,
    left: 10,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: 'rgba(246, 243, 234, 0.95)',
    borderWidth: 1,
    borderColor: '#d8d2c2',
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  weatherPillText: {
    color: '#1e3a2b',
    fontSize: 13,
    fontWeight: '700',
  },
  // Pilule « Marquer », empilée au-dessus de la pilule météo.
  markPill: {
    position: 'absolute',
    bottom: 96,
    left: 10,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: 'rgba(246, 243, 234, 0.95)',
    borderWidth: 1,
    borderColor: '#d8d2c2',
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  markerEmoji: {
    fontSize: 24,
    textShadowColor: 'rgba(255, 255, 255, 0.9)',
    textShadowRadius: 4,
  },
  returnBanner: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: 'rgba(30, 58, 43, 0.95)',
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  returnText: {
    flex: 1,
    color: '#ffffff',
  },
  returnAction: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
  },
  returnActionText: {
    color: '#ffffff',
    fontSize: 15,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  sheet: {
    padding: Spacing.four,
    paddingBottom: Spacing.six,
    gap: Spacing.two,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  customRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  customInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#d8d2c2',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 15,
  },
  panel: {
    padding: Spacing.four,
    gap: Spacing.three,
  },
  waitingRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    alignItems: 'center',
  },
  permissionBox: {
    gap: Spacing.three,
    alignItems: 'flex-start',
  },
  alertText: {
    color: '#c0331b',
    fontWeight: '600',
  },
  statsRow: {
    flexDirection: 'row',
    gap: Spacing.six,
  },
  stat: {
    gap: 2,
  },
});
