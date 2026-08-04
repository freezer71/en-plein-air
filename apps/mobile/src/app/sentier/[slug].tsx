import * as FileSystem from 'expo-file-system';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Extrapolation,
  FadeInDown,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { defaultEntitlements, formatDistanceM, formatDurationMin, hasFeature } from '@epa/core';
import { EffortBadge } from '@/components/effort-badge';
import { ElevationProfile, type ScrubPoint } from '@/components/elevation-profile';
import {
  CampIcon,
  Icon,
  MapIcon,
  PinIcon,
  RestIcon,
  SupplyIcon,
  TentIcon,
  ViewpointIcon,
  WarningIcon,
  WaterIcon,
  type IconProps,
} from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MapMarker, TrailMap } from '@/components/trail-map';
import { TrailModeration } from '@/components/trail-moderation';
import { Button } from '@/components/ui/button';
import { PressableScale } from '@/components/ui/pressable-scale';
import { WeatherChart } from '@/components/weather-chart';
import { WeatherTimeline } from '@/components/weather-timeline';
import { WeatherWindows } from '@/components/weather-windows';
import { Fonts, INK_SOLID, ON_INK, Radii, Spacing } from '@/constants/theme';
import { BASE_URL, getAccessToken, useSession } from '@/features/auth/session';
import { useTrailPack } from '@/features/offline/offline-packs';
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
  useTrailRegulation,
  useWeather,
  type CheckpointKind,
} from '@/features/trails/api';
import {
  deleteUserTrail,
  recomputeUserTrail,
  setUserTrailVisibility,
} from '@/features/user-trails/api';
import { ZONE_TYPE_LABEL_KEYS } from '@/features/zones/api';
import { useTheme } from '@/hooks/use-theme';
import { haptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { isBuiltWater } from '@/lib/poi';
import { safeHttpUrl } from '@/lib/safe-url';
import { showToast } from '@/lib/toast';
import { OfflineBanner } from '@/components/offline-banner';
import { ZONE_COLORS } from '@/components/zones-layer';
import { MAP_STYLES } from '@/lib/map-styles';
import { weatherCodeLabel } from '@/lib/weather';

/** Header carte plein cadre qui coulisse en parallaxe sous le contenu. */
const HEADER_HEIGHT = 400;

const KINDS: CheckpointKind[] = ['bivouac', 'eau', 'ravitaillement', 'repos', 'vue', 'autre'];

type IconComponent = (props: IconProps) => ReactElement;

/** Icône (composant vectoriel) associée à chaque type de checkpoint. */
const KIND_ICON: Record<CheckpointKind, IconComponent> = {
  bivouac: TentIcon,
  eau: WaterIcon,
  ravitaillement: SupplyIcon,
  repos: RestIcon,
  vue: ViewpointIcon,
  autre: PinIcon,
};

/** Pastille par verdict bivouac — mêmes teintes que la couche carte
    (rendu statut, hors tokens de thème). */
const VERDICT_COLORS: Record<string, string> = {
  ...ZONE_COLORS,
  aucune: '#2e7d46', // fixe : vert « aucune interdiction nationale connue »
};

const VERDICT_LABEL_KEYS: Record<string, string> = {
  interdit: 'regulation.verdictInterdit',
  reglemente: 'regulation.verdictReglemente',
  info: 'regulation.verdictInfo',
  aucune: 'regulation.verdictAucune',
};

export default function TrailDetailScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { data: trail, loading, stale, storedAt, reload: reloadTrail } = useTrail(slug);
  const sessionStatus = useSession((s) => s.status);
  const signedIn = sessionStatus === 'signedIn';
  const user = useSession((s) => s.user);
  const isOwner = trail?.ownerId != null && trail.ownerId === user?.id;
  const [ownerBusy, setOwnerBusy] = useState(false);

  const line = useMemo(() => (trail ? toPolyline(trail.geometry) : []), [trail]);
  const mid = line[Math.floor(line.length / 2)];
  const elevation = trail?.elevationProfile?.[0]?.[1];
  const { data: weather } = useWeather(
    mid?.lat,
    mid?.lng,
    elevation != null ? Math.round(elevation) : undefined,
  );

  const { data: savedIds, reload: reloadSaved } = useSavedTrailIds(signedIn);
  const savedSet = useMemo(() => new Set(savedIds ?? []), [savedIds]);
  const isSaved = trail != null && savedSet.has(trail.id);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);

  // Checkpoints personnels + spots bivouac suggérés + POI BD TOPO (eau, camp).
  const spots = useBivouacSpots(slug);
  const pois = useTrailPois(slug);
  const checkpoints = useCheckpoints(slug, signedIn);
  const regulation = useTrailRegulation(slug);
  const waterCount = pois.data?.filter((p) => p.kind === 'water').length ?? 0;
  const campCount = pois.data?.filter((p) => p.kind === 'camp').length ?? 0;

  // Enrichissement serveur (eau, bivouacs) encore en cours après un import :
  // la fiche se met à jour toute seule — polling borné, puis les marqueurs
  // sont rechargés dès que le statut quitte « pending ».
  const [enrichTimedOut, setEnrichTimedOut] = useState(false);
  const enriching = isOwner && trail?.enrichmentStatus === 'pending' && !enrichTimedOut;
  useEffect(() => {
    if (!enriching) return;
    const interval = setInterval(reloadTrail, 4000);
    const timeout = setTimeout(() => setEnrichTimedOut(true), 60_000);
    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [enriching, reloadTrail]);
  const prevEnrichStatus = useRef(trail?.enrichmentStatus);
  useEffect(() => {
    const status = trail?.enrichmentStatus;
    if (prevEnrichStatus.current === 'pending' && status != null && status !== 'pending') {
      spots.reload();
      pois.reload();
    }
    prevEnrichStatus.current = status;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trail?.enrichmentStatus]);
  const [draft, setDraft] = useState<{ lat: number; lng: number } | null>(null);
  const [draftKind, setDraftKind] = useState<CheckpointKind>('bivouac');
  const [draftName, setDraftName] = useState('');
  const [busy, setBusy] = useState(false);

  // Scrub du profil altimétrique → point surligné sur la carte + haptique.
  const [scrub, setScrub] = useState<ScrubPoint | null>(null);
  const lastHapticBucket = useRef<number | null>(null);
  const handleScrub = useCallback((point: ScrubPoint | null) => {
    setScrub(point);
    if (!point) {
      lastHapticBucket.current = null;
      return;
    }
    // Un léger tic tous les ~500 m franchis (throttle par ref, hors worklet).
    const bucket = Math.floor(point.distanceM / 500);
    if (lastHapticBucket.current !== bucket) {
      lastHapticBucket.current = bucket;
      haptic.selection();
    }
  }, []);

  // Parallaxe : le header suit le scroll à mi-vitesse, léger zoom au overscroll.
  const scrollY = useSharedValue(0);
  const scrollHandler = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const headerStyle = useAnimatedStyle(() => {
    if (reducedMotion) return {};
    const y = scrollY.value;
    return {
      transform: [
        { translateY: y < 0 ? 0 : y * 0.5 },
        { scale: y < 0 ? 1 + -y / HEADER_HEIGHT : 1 },
      ],
    };
  });

  const toggleSave = async () => {
    if (!trail) return;
    if (!signedIn) {
      router.push('/login');
      return;
    }
    setSaving(true);
    setSaveError(false);
    const willSave = !isSaved;
    const ok = await setTrailSaved(trail.id, willSave);
    setSaving(false);
    // Sur échec réseau : toast + erreur inline discrète, on ne bascule pas l'état.
    if (!ok) {
      setSaveError(true);
      showToast(t('trail.saveError'), 'error');
      return;
    }
    showToast(t(willSave ? 'toast.trailSaved' : 'toast.trailUnsaved'), 'success');
    reloadSaved();
  };

  const saveDraft = async () => {
    if (!draft || !trail) return;
    setBusy(true);
    const created = await addCheckpoint(slug, draftKind, draftName.trim(), draft.lat, draft.lng);
    setBusy(false);
    if (created) {
      setDraft(null);
      setDraftName('');
      showToast(t('toast.checkpointAdded'), 'success');
      checkpoints.reload();
    } else {
      showToast(t('trail.saveError'), 'error');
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

  // Relance le calcul serveur des points d'eau et bivouacs (Overpass a pu
  // être indisponible à l'import), puis recharge les marqueurs affichés.
  const [recomputing, setRecomputing] = useState(false);
  const recompute = async () => {
    if (!trail) return;
    setRecomputing(true);
    const ok = await recomputeUserTrail(trail.id);
    setRecomputing(false);
    if (ok) {
      spots.reload();
      pois.reload();
      showToast(t('toast.recomputeDone'), 'success');
    } else {
      showToast(t('toast.recomputeError'), 'error');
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
    Alert.alert(t('userTrails.deleteConfirmTitle'), t('userTrails.deleteConfirmMessage'), [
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
    ]);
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
  const poiItems = [
    waterCount > 0 ? t('trail.poiWater', { count: waterCount }) : null,
    campCount > 0 ? t('trail.poiCamp', { count: campCount }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const hasElevation = (trail.elevationProfile?.length ?? 0) > 1;
  const enter = (index: number) =>
    reducedMotion ? undefined : FadeInDown.duration(380).delay(index * 55);

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen
        options={{
          title: trail.name,
          headerTransparent: true,
          headerBackground: () => <HeaderScrim scrollY={scrollY} color={theme.background} />,
        }}
      />

      <Animated.ScrollView
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}>
        {/* Header carte plein cadre en parallaxe. */}
        <Animated.View style={[styles.header, headerStyle]}>
          <TrailMap
            line={line}
            highlightPoint={scrub ? { lat: scrub.lat, lng: scrub.lng } : null}
            // 56 : juste sous le rang back/titre transparent.
            //
            // BUDGET DE HAUTEUR — à recalculer dès qu'on touche à la colonne,
            // à cet inset ou à HEADER_HEIGHT. La colonne doit tenir dans
            // HEADER_HEIGHT − 16 − (insets.top + 56), soit ~269 pt sur un
            // écran à encoche. Elle vaut aujourd'hui 195 pt : relief (44) +
            // zones (44) + stepper de zoom (91) + 2 écarts de 8, à partir de
            // top 47. C'est précisément ce budget qui impose `showFitTrail`
            // à false ici : avec « recadrer », on repassait à 247 pt et le
            // bouton était rogné par la feuille de contenu. La carte s'ouvrant
            // déjà cadrée sur le tracé, c'est le contrôle le plus dispensable.
            //
            // La bulle d'expo-dev-client qui avale les taps est un problème de
            // dev : elle se contourne dans les flows Maestro, pas ici.
            overlayTopInset={insets.top + 56}
            showFitTrail={false}
            onLongPress={signedIn ? (lngLat) => setDraft(lngLat) : undefined}>
            {(spots.data ?? []).map((spot, i) => (
              <MapMarker key={`spot-${i}`} lngLat={[spot.lng, spot.lat]}>
                {/* Orange : emplacement en zone réglementée (toléré sous
                    conditions) — l'API ne sert jamais de spot en zone interdite. */}
                <View
                  style={[styles.spotMarker, spot.reglemente && styles.spotMarkerReglemente]}>
                  <TentIcon size={15} color="#ffffff" /* fixe : icône sur marqueur carte */ />
                </View>
              </MapMarker>
            ))}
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
            {(checkpoints.data ?? []).map((cp) => {
              const CpIcon = KIND_ICON[cp.kind] ?? PinIcon;
              return (
                <MapMarker key={cp.id} lngLat={[cp.lng, cp.lat]}>
                  <View
                    style={[styles.checkpointMarker, { backgroundColor: theme.backgroundElement }]}>
                    <CpIcon size={15} color={theme.text} />
                  </View>
                </MapMarker>
              );
            })}
            {draft &&
              (() => {
                const DraftIcon = KIND_ICON[draftKind];
                return (
                  <MapMarker lngLat={[draft.lng, draft.lat]}>
                    <View
                      style={[
                        styles.draftMarker,
                        { borderColor: theme.blaze, backgroundColor: theme.backgroundElement },
                      ]}>
                      <DraftIcon size={16} color={theme.text} />
                    </View>
                  </MapMarker>
                );
              })()}
          </TrailMap>
        </Animated.View>

        {/* Contenu en feuille arrondie qui coulisse par-dessus la carte. */}
        <ThemedView style={styles.sheet}>
          <OfflineBanner stale={stale} storedAt={storedAt} />

          <Animated.View entering={enter(0)} style={styles.section}>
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
          </Animated.View>

          <Animated.View entering={enter(1)} style={styles.section}>
            <View style={styles.statsRow}>
              <Stat label={t('trail.distance')} value={formatDistanceM(trail.lengthM)} />
              {trail.ascentM != null && (
                <Stat label={t('trail.ascent')} value={`${trail.ascentM} m`} />
              )}
              {trail.descentM != null && (
                <Stat label={t('trail.descent')} value={`${trail.descentM} m`} />
              )}
              {trail.durationEstMin != null && (
                <Stat label={t('trail.duration')} value={formatDurationMin(trail.durationEstMin)} />
              )}
            </View>

            {hasElevation && (
              <ThemedView
                type="backgroundElement"
                style={[styles.profileCard, { borderColor: theme.contour }]}>
                <ElevationProfile
                  profile={trail.elevationProfile as [number, number][]}
                  line={line}
                  onScrub={handleScrub}
                />
              </ThemedView>
            )}
          </Animated.View>

          {/* Checkpoints personnels et spots bivouac suggérés. */}
          <Animated.View entering={enter(2)}>
            <ThemedView
              type="backgroundElement"
              style={[styles.poiCard, { borderColor: theme.contour }]}>
              <ThemedText type="subtitle">{t('checkpoints.title')}</ThemedText>
              {(spots.data?.length ?? 0) > 0 && (
                <View style={styles.weatherLine}>
                  <TentIcon size={16} color={theme.textSecondary} />
                  <ThemedText
                    type="small"
                    themeColor="textSecondary"
                    style={styles.flexText}>
                    {t('checkpoints.suggested', { count: spots.data!.length })}
                  </ThemedText>
                </View>
              )}
              {waterCount + campCount > 0 && (
                <>
                  <ThemedText type="small" themeColor="textSecondary" testID="poi-count">
                    {t('trail.poiOnTrail', { items: poiItems })}
                  </ThemedText>
                  {waterCount > 0 && (
                    <ThemedText type="small" themeColor="textSecondary">
                      {t('trail.waterDisclaimer')}
                    </ThemedText>
                  )}
                </>
              )}
              {/* Absence d'eau explicite (POI chargés, zéro point d'eau) :
                  info de sécurité, pas un simple vide — tue tant que la
                  recherche tourne encore côté serveur. */}
              {pois.data != null && waterCount === 0 && !enriching && (
                <ThemedText type="small" themeColor="textSecondary" testID="poi-no-water">
                  {t('trail.noWater')}
                </ThemedText>
              )}
              {/* Trace importée : recherche eau/bivouac en cours (import
                  récent), sinon le propriétaire peut relancer le calcul. */}
              {isOwner && enriching && (
                <View style={styles.enrichingRow} testID="trail-enriching">
                  <ActivityIndicator size="small" />
                  <ThemedText type="small" themeColor="textSecondary" style={styles.flexText}>
                    {t('userTrails.enriching')}
                  </ThemedText>
                </View>
              )}
              {isOwner && !enriching && (
                <>
                  <ThemedText type="small" themeColor="textSecondary">
                    {trail.enrichmentStatus === 'failed'
                      ? t('userTrails.enrichFailed')
                      : t('userTrails.recomputeHint')}
                  </ThemedText>
                  <Button
                    label={t('userTrails.recompute')}
                    variant="ghost"
                    fullWidth
                    loading={recomputing}
                    onPress={() => void recompute()}
                    testID="trail-recompute"
                  />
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
                  {(checkpoints.data ?? []).map((cp) => {
                    const CpIcon = KIND_ICON[cp.kind] ?? PinIcon;
                    return (
                      <View key={cp.id} style={[styles.poiRow, { borderColor: theme.contour }]}>
                        <View style={styles.poiRowLabel}>
                          <CpIcon size={16} color={theme.textSecondary} />
                          <ThemedText type="small" style={styles.flexText}>
                            {t(`checkpoints.kinds.${cp.kind}`)}
                            {cp.name ? ` — ${cp.name}` : ''}
                          </ThemedText>
                        </View>
                        <PressableScale
                          haptic="warning"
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
                        </PressableScale>
                      </View>
                    );
                  })}
                </>
              )}
            </ThemedView>
          </Animated.View>

          {/* Réglementation bivouac : zones protégées croisées par le tracé.
              Encart masqué si l'API est muette (plutôt que d'affirmer à tort
              « aucune zone ») ; consultable hors-ligne via le cache disque. */}
          {regulation.data && (
            <Animated.View entering={enter(3)}>
              <ThemedView
                type="backgroundElement"
                style={[styles.poiCard, { borderColor: theme.contour }]}
                testID="regulation-card">
                <ThemedText type="subtitle">{t('regulation.title')}</ThemedText>
                <View style={styles.regulationVerdict} testID="regulation-verdict">
                  <View
                    style={[
                      styles.regulationDot,
                      { backgroundColor: VERDICT_COLORS[regulation.data.verdict] },
                    ]}
                  />
                  <ThemedText type="small" style={styles.flexText}>
                    {t(VERDICT_LABEL_KEYS[regulation.data.verdict] ?? 'regulation.verdictAucune')}
                  </ThemedText>
                </View>
                {regulation.data.zones.map((zone) => {
                  const officielle = safeHttpUrl(zone.urlOfficielle);
                  const fiche = safeHttpUrl(zone.urlFiche);
                  return (
                    <View key={zone.id ?? zone.nomSite} style={styles.regulationZone}>
                      <ThemedText type="small">
                        {zone.nomSite}
                        {'  '}
                        <ThemedText type="small" themeColor="textSecondary">
                          {t(ZONE_TYPE_LABEL_KEYS[zone.type] ?? 'regulation.title')}
                        </ThemedText>
                      </ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {zone.regle}
                      </ThemedText>
                      {(officielle || fiche) && (
                        <View style={styles.regulationLinks}>
                          {officielle && (
                            <PressableScale
                              onPress={() => void Linking.openURL(officielle)}
                              hitSlop={6}
                              accessibilityRole="link">
                              <ThemedText type="small" style={{ color: theme.blaze }}>
                                {t('regulation.seeRule')}
                              </ThemedText>
                            </PressableScale>
                          )}
                          {fiche && (
                            <PressableScale
                              onPress={() => void Linking.openURL(fiche)}
                              hitSlop={6}
                              accessibilityRole="link">
                              <ThemedText type="small" style={{ color: theme.blaze }}>
                                {t('regulation.inpnSheet')}
                              </ThemedText>
                            </PressableScale>
                          )}
                        </View>
                      )}
                    </View>
                  );
                })}
                {regulation.stale && (
                  <ThemedText type="small" themeColor="textSecondary">
                    {t('regulation.stale')}
                  </ThemedText>
                )}
                <ThemedText type="small" themeColor="textSecondary">
                  {t('regulation.disclaimer')}
                </ThemedText>
              </ThemedView>
            </Animated.View>
          )}

          {((w && wLabel) || weather?.daily) && (
            <Animated.View entering={enter(3)} style={styles.section}>
              {w && wLabel && (
                <ThemedView
                  type="backgroundElement"
                  style={[styles.weatherCard, { borderColor: theme.contour }]}>
                  <ThemedText type="subtitle">{t('trail.weatherNow')}</ThemedText>
                  <View style={styles.weatherLine}>
                    <Icon name={wLabel.icon} size={20} color={theme.text} />
                    <ThemedText>
                      {Math.round(w.temperatureC)}°C · {wLabel.label} ·{' '}
                      {Math.round(w.windSpeedKmh)} km/h
                    </ThemedText>
                  </View>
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
                  {/* Attribution Open-Meteo : imposée par la licence CC BY 4.0. */}
                  <ThemedText type="small" themeColor="textSecondary">
                    {t('weather.attribution')}
                  </ThemedText>
                </ThemedView>
              )}
              {weather?.daily && (
                <WeatherWindows daily={weather.daily} durationEstMin={trail.durationEstMin} />
              )}
            </Animated.View>
          )}

          <Animated.View entering={enter(4)} style={styles.section}>
            <ThemedText type="small" themeColor="textSecondary">
              {t('trail.estimatedNote')}
            </ThemedText>

            <Button
              label={t('trail.start')}
              fullWidth
              onPress={() => router.push(`/sortie/${trail.slug}`)}
              testID="trail-start"
            />

            <OfflinePackButton slug={trail.slug} line={line} name={trail.name} />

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
            {saveError && (
              <View style={styles.inlineError}>
                <WarningIcon size={14} color={theme.blaze} />
                <ThemedText type="small" style={[styles.flexText, { color: theme.blaze }]}>
                  {t('trail.saveError')}
                </ThemedText>
              </View>
            )}

            <Button
              label={t('trail.exportGpx')}
              variant="ghost"
              fullWidth
              loading={exporting}
              onPress={() => void exportGpx()}
              testID="trail-export-gpx"
            />

            {/* Trace publiée par quelqu'un d'autre : voie de recours (guideline
                App Store 1.2). Le catalogue OSM/admin n'a pas d'ownerId. */}
            {trail.visibility === 'public' && trail.ownerId != null && !isOwner && (
              <TrailModeration slug={trail.slug} ownerId={trail.ownerId} />
            )}
          </Animated.View>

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
        </ThemedView>
      </Animated.ScrollView>

      {/* Formulaire de checkpoint : overlay flottant sous le header (appui long). */}
      {draft && (
        <ThemedView
          type="backgroundElement"
          style={[styles.draftForm, { borderColor: theme.contour, top: insets.top + 52 }]}
          testID="checkpoint-draft">
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.kindChips}>
              {KINDS.map((kind) => {
                const ChipIcon = KIND_ICON[kind];
                const active = draftKind === kind;
                return (
                  <PressableScale
                    key={kind}
                    haptic="selection"
                    onPress={() => setDraftKind(kind)}
                    accessibilityState={{ selected: active }}
                    testID={`kind-${kind}`}
                    style={[
                      styles.kindChip,
                      active
                        ? { backgroundColor: INK_SOLID, borderColor: INK_SOLID }
                        : { backgroundColor: theme.background, borderColor: theme.contour },
                    ]}>
                    <ChipIcon size={14} color={active ? ON_INK : theme.textSecondary} />
                    <ThemedText
                      type="small"
                      style={active ? styles.kindChipActive : undefined}
                      themeColor={active ? undefined : 'textSecondary'}>
                      {t(`checkpoints.kinds.${kind}`)}
                    </ThemedText>
                  </PressableScale>
                );
              })}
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
    </ThemedView>
  );
}

/** Voile de header qui s'opacifie au scroll pour garder le titre lisible. */
function HeaderScrim({ scrollY, color }: { scrollY: SharedValue<number>; color: string }) {
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(
      scrollY.value,
      [0, HEADER_HEIGHT * 0.55],
      [0.12, 0.96],
      Extrapolation.CLAMP,
    ),
  }));
  return <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: color }, style]} />;
}

/** Bouton 3 états du pack de tuiles hors-ligne (télécharger / en cours / prêt). */
function OfflinePackButton({
  slug,
  line,
  name,
}: {
  slug: string;
  line: { lat: number; lng: number }[];
  name: string;
}) {
  const theme = useTheme();
  const pack = useTrailPack(slug, line, name);
  const styleLabel = t(MAP_STYLES[pack.styleId].labelKey);

  if (line.length < 2) return null;

  const confirmRemove = () =>
    Alert.alert(t('offline.deletePackTitle'), t('offline.deletePackMessage', { name }), [
      { text: t('offline.cancel'), style: 'cancel' },
      { text: t('offline.deletePackConfirm'), style: 'destructive', onPress: pack.remove },
    ]);

  let label: string;
  let hint: string | null = null;
  let onPress: () => void;
  if (pack.status === 'downloading') {
    label = t('offline.downloading', { percent: pack.percent });
    hint = t('offline.downloadingHint');
    onPress = pack.remove;
  } else if (pack.status === 'complete') {
    label = t('offline.downloaded', { size: formatMo(pack.sizeBytes) });
    hint = t('offline.downloadedHint');
    onPress = confirmRemove;
  } else {
    label = t('offline.downloadWithStyle', { style: styleLabel });
    onPress = pack.download;
  }

  return (
    <View style={styles.packWrap}>
      <PressableScale
        haptic="impact"
        onPress={onPress}
        testID="trail-offline-pack"
        style={[styles.packButton, { borderColor: theme.contour }]}>
        <MapIcon size={18} color={theme.text} />
        <View style={styles.flexText}>
          <ThemedText type="small" style={styles.packLabel}>
            {label}
          </ThemedText>
          {hint && (
            <ThemedText type="small" themeColor="textSecondary">
              {hint}
            </ThemedText>
          )}
        </View>
      </PressableScale>
      {pack.status === 'error' && (
        <View style={styles.inlineError}>
          <WarningIcon size={14} color={theme.blaze} />
          <ThemedText type="small" style={[styles.flexText, { color: theme.blaze }]}>
            {t('offline.error')}
          </ThemedText>
          <PressableScale haptic="impact" onPress={pack.download} hitSlop={8}>
            <ThemedText type="small" style={{ color: theme.blaze }}>
              {t('offline.retry')}
            </ThemedText>
          </PressableScale>
        </View>
      )}
    </View>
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

/** Taille d'un pack en Mo entiers (min 1 dès qu'un octet est stocké). */
function formatMo(bytes: number): number {
  if (bytes <= 0) return 0;
  return Math.max(1, Math.round(bytes / (1024 * 1024)));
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
  scrollContent: {
    paddingBottom: Spacing.six,
  },
  header: {
    height: HEADER_HEIGHT,
  },
  sheet: {
    marginTop: -Radii.card,
    borderTopLeftRadius: Radii.card,
    borderTopRightRadius: Radii.card,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    gap: Spacing.three,
  },
  section: {
    gap: Spacing.three,
  },
  flexText: {
    flexShrink: 1,
  },
  // fixe : marqueur bivouac sur la carte (contours/aplat lisibles sur les tuiles)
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
  // fixe : même orange que la couche zones (statut réglementé)
  spotMarkerReglemente: {
    backgroundColor: '#e67e22',
  },
  // fixe : marqueur point d'eau — équipement bâti (fontaine, source captée)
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
  // fixe : marqueur point d'eau — eau brute ou nature inconnue (contour bleu, fond clair)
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
  checkpointMarker: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#ffffff', // fixe : anneau blanc du marqueur carte (fond thémé inline)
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
  draftForm: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    borderWidth: 1,
    borderRadius: Radii.card,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    gap: Spacing.two,
    shadowColor: '#000000', // fixe : ombre portée
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  kindChips: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  kindChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    borderRadius: Radii.pill,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: 6,
  },
  kindChipActive: {
    color: ON_INK,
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
  profileCard: {
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.three,
  },
  poiCard: {
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  enrichingRow: {
    flexDirection: 'row',
    alignItems: 'center',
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
  regulationVerdict: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  regulationDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  regulationZone: {
    gap: Spacing.one,
    paddingLeft: Spacing.two,
    borderLeftWidth: 2,
    borderLeftColor: 'rgba(127, 127, 127, 0.25)', // fixe : filet neutre, lisible clair/sombre
  },
  regulationLinks: {
    flexDirection: 'row',
    gap: Spacing.three,
  },
  poiRowLabel: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  weatherCard: {
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.one,
  },
  // Icône + texte sur une ligne, le texte pouvant passer à la ligne.
  weatherLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  packWrap: {
    gap: Spacing.two,
  },
  packButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1.5,
    borderRadius: Radii.pill,
    minHeight: 48,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  packLabel: {
    fontFamily: Fonts.sansSemiBold,
  },
  inlineError: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
});
