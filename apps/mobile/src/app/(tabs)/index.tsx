import * as Location from 'expo-location';
import { Link, router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  ASCENT_RANGES,
  DURATION_RANGES,
  formatDistanceM,
  LENGTH_RANGES,
} from '@epa/core';
import type { Place } from '@epa/api-client';
import { EffortBadge } from '@/components/effort-badge';
import { Button } from '@/components/ui/button';
import { ExploreMap, type ExploreMapHandle } from '@/components/explore-map';
import { CloseIcon } from '@/components/icons';
import { OfflineBanner } from '@/components/offline-banner';
import { SearchSuggestions } from '@/components/search-suggestions';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TrailRow } from '@/components/trail-row';
import { TrailRowSkeleton } from '@/components/trail-row-skeleton';
import { BottomTabInset, INK_SOLID, ON_INK, Radii, Spacing } from '@/constants/theme';
import { api, useSession } from '@/features/auth/session';
import { hasSeenWelcome } from '@/features/onboarding/first-launch';
import { loadActiveOuting } from '@/features/outing/active-outing';
import { useTheme } from '@/hooks/use-theme';
import { requestLocationPermission } from '@/hooks/use-location-permission';
import { useUserLocation } from '@/hooks/use-user-location';
import {
  DEFAULT_NEAR,
  toPolyline,
  useSavedTrails,
  type TrailSummary,
} from '@/features/trails/api';
import { usePaginatedTrails } from '@/features/trails/use-paginated-trails';
import { t } from '@/lib/i18n';
import { useLoadable } from '@/lib/use-loadable';

/** Nombre de fantômes affichés pendant le chargement initial des listes. */
const SKELETON_ROWS = [0, 1, 2, 3, 4];

const EFFORT_FILTERS = [1, 2, 3, 4, 5];

/** Budget de marqueurs sur la carte, quel que soit le cumul paginé en liste. */
const MAP_MARKER_BUDGET = 50;

/**
 * Centre de recherche et sa provenance :
 * - 'pan'   : déplacement de la carte (rayon = viewport) — écrase le lieu ;
 * - 'me'    : puce « Autour de moi » (position GPS ponctuelle) ;
 * - 'place' : lieu choisi dans les suggestions (label affiché en puce).
 */
type NearState = {
  lat: number;
  lng: number;
  radiusM?: number;
  source: 'pan' | 'me' | 'place';
  label?: string;
};

/**
 * Tranches sélectionnées des filtres dimensionnels : index dans
 * `LENGTH_RANGES`/`DURATION_RANGES`/`ASCENT_RANGES` (undefined = aucune
 * sélection), single-select par dimension — même motif que le store web.
 */
type Ranges = { length?: number; duration?: number; ascent?: number };
type RangeDimension = keyof Ranges;

/**
 * Une tranche filtre un sentier hors résultats si sa valeur est manquante en
 * base (durée/D+ nullables) — même comportement que le filtre borné SQL côté
 * serveur (`dimensionFilter` de `store_pg.go`), bornes min/max inclusives.
 */
function inFilterRange(
  value: number | undefined,
  range: { min?: number; max?: number } | undefined,
): boolean {
  if (!range) return true;
  if (value == null) return false;
  if (range.min != null && value < range.min) return false;
  if (range.max != null && value > range.max) return false;
  return true;
}

// Reprise de sortie : une seule vérification par démarrage à froid.
let resumeChecked = false;

/**
 * Écran Explorer façon Airbnb : la carte EST la recherche. Marqueurs au
 * départ de chaque sentier, tracé au clic, bascule liste/carte, re-recherche
 * quand on déplace la carte.
 */
export default function ExplorerScreen() {
  const theme = useTheme();
  // Déclaré avant le suivi de position : c'est lui qui décide si le GPS a un
  // consommateur (en mode liste, `ExploreMap` est démonté).
  const [mode, setMode] = useState<'carte' | 'liste'>('carte');
  // Position + orientation du téléphone, affichées sur la carte. Le suivi se
  // coupe hors focus (autre onglet, guidage poussé au-dessus) et en mode liste.
  const userLocation = useUserLocation(mode === 'carte');
  const sessionStatus = useSession((s) => s.status);

  // Une sortie était en cours à la fermeture de l'app → reprendre le
  // guidage directement sur le bon sentier.
  useEffect(() => {
    if (resumeChecked) return;
    // Onboarding prioritaire au tout premier lancement : on n'a pas encore
    // consommé la vérification de reprise (elle reste valable au prochain
    // démarrage, une fois l'écran de bienvenue passé).
    if (!hasSeenWelcome()) {
      router.push('/bienvenue');
      return;
    }
    resumeChecked = true;
    const active = loadActiveOuting();
    if (active) router.push(`/sortie/${active.slug}`);
  }, []);

  const [search, setSearch] = useState('');
  const [efforts, setEfforts] = useState<Set<number>>(new Set());
  const [ranges, setRanges] = useState<Ranges>({});
  const [loop, setLoop] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [near, setNear] = useState<NearState | undefined>();
  const [selected, setSelected] = useState<TrailSummary | null>(null);
  const moveDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mapHandle = useRef<ExploreMapHandle>(null);

  const query = useMemo(
    () => ({
      q: search.trim() || undefined,
      efforts: [...efforts],
      near: near ? { lat: near.lat, lng: near.lng } : undefined,
      radiusM: near?.radiusM,
      lengthMin: ranges.length != null ? LENGTH_RANGES[ranges.length]?.min : undefined,
      lengthMax: ranges.length != null ? LENGTH_RANGES[ranges.length]?.max : undefined,
      durationMin: ranges.duration != null ? DURATION_RANGES[ranges.duration]?.min : undefined,
      durationMax: ranges.duration != null ? DURATION_RANGES[ranges.duration]?.max : undefined,
      ascentMin: ranges.ascent != null ? ASCENT_RANGES[ranges.ascent]?.min : undefined,
      ascentMax: ranges.ascent != null ? ASCENT_RANGES[ranges.ascent]?.max : undefined,
      loop: loop || undefined,
    }),
    [search, efforts, near, ranges, loop],
  );
  const list = usePaginatedTrails(query);
  const saved = useSavedTrails(favoritesOnly && sessionStatus === 'signedIn');

  // Le tracé n'est chargé qu'au clic sur un marqueur : sans sélection, aucun
  // fetch (un slug vide déclencherait un GET voué à l'échec à chaque montage).
  const selectedSlug = selected?.slug ?? '';
  const selectedDetail = useLoadable(
    async () => {
      if (!selectedSlug) return null;
      const res = await api.GET('/trails/{slug}', {
        params: { path: { slug: selectedSlug } },
      });
      return res.data ?? null;
    },
    [selectedSlug],
    selectedSlug ? `trail:${selectedSlug}` : undefined,
  );
  const selectedLine = useMemo(
    () =>
      selected && selectedDetail.data ? toPolyline(selectedDetail.data.geometry) : [],
    [selected, selectedDetail.data],
  );

  const trails = useMemo(() => {
    const base = favoritesOnly ? (saved.data ?? []) : list.items;
    if (!favoritesOnly) return base;
    // Mode favoris : le serveur ne filtre que par id (route dédiée), on
    // rejoue ici q/efforts/tranches/boucle côté client — mêmes critères que
    // la recherche paginée.
    return base.filter(
      (trail) =>
        (!query.q || trail.name.toLowerCase().includes(query.q.toLowerCase())) &&
        (efforts.size === 0 ||
          (trail.effortLevel != null && efforts.has(trail.effortLevel))) &&
        inFilterRange(trail.lengthM, ranges.length != null ? LENGTH_RANGES[ranges.length] : undefined) &&
        inFilterRange(
          trail.durationEstMin,
          ranges.duration != null ? DURATION_RANGES[ranges.duration] : undefined,
        ) &&
        inFilterRange(trail.ascentM, ranges.ascent != null ? ASCENT_RANGES[ranges.ascent] : undefined) &&
        (!loop || trail.isLoop),
    );
  }, [favoritesOnly, list.items, saved.data, query.q, efforts, ranges, loop]);

  // La carte n'affiche que la première page, même si la liste a accumulé
  // plusieurs pages en scroll infini avant la bascule.
  const mapTrails = useMemo(() => trails.slice(0, MAP_MARKER_BUDGET), [trails]);

  const loading = favoritesOnly ? saved.loading : list.loading;

  const toggleEffort = (level: number) => {
    setEfforts((prev) => {
      const next = new Set(prev);
      if (next.has(level)) next.delete(level);
      else next.add(level);
      return next;
    });
  };

  // Single-select par dimension : re-tap sur la tranche déjà active = off.
  const toggleRange = (dimension: RangeDimension, index: number) => {
    setRanges((prev) => ({
      ...prev,
      [dimension]: prev[dimension] === index ? undefined : index,
    }));
  };

  const toggleLoop = () => setLoop((v) => !v);

  const toggleNearMe = async () => {
    if (near?.source === 'me') {
      setNear(undefined);
      return;
    }
    // Le prompt de permission part d'ici (geste explicite), plus au montage.
    // En cas de refus : proposer d'ouvrir les réglages plutôt qu'un échec muet.
    if (!(await requestLocationPermission())) {
      Alert.alert(t('trails.locationDeniedTitle'), t('trails.locationDeniedBody'), [
        { text: t('trails.cancel'), style: 'cancel' },
        { text: t('outing.openSettings'), onPress: () => void Linking.openSettings() },
      ]);
      return;
    }
    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    setNear({ lat: pos.coords.latitude, lng: pos.coords.longitude, source: 'me' });
  };

  // Airbnb-style : déplacer la carte relance la recherche autour du centre,
  // dans le rayon du viewport. Écrase un éventuel lieu choisi (la puce
  // disparaît) : la recherche n'est plus « autour de X ». Le bouton de
  // recentrage ancre la recherche sur la position → puce « Autour de moi ».
  const onUserMove = (move: {
    lat: number;
    lng: number;
    radiusM: number;
    recentered?: boolean;
  }) => {
    if (moveDebounce.current) clearTimeout(moveDebounce.current);
    moveDebounce.current = setTimeout(
      () =>
        setNear({
          lat: move.lat,
          lng: move.lng,
          radiusM: move.radiusM,
          source: move.recentered ? 'me' : 'pan',
        }),
      500,
    );
  };

  // Lieu choisi dans les suggestions : recherche + caméra recentrées dessus.
  const selectPlace = (place: Place) => {
    setSearch('');
    Keyboard.dismiss();
    setNear({ lat: place.lat, lng: place.lng, source: 'place', label: place.label });
    mapHandle.current?.easeTo({ lat: place.lat, lng: place.lng }, 12);
  };

  const selectTrailSuggestion = (trail: TrailSummary) => {
    Keyboard.dismiss();
    router.push(`/sentier/${trail.slug}`);
  };

  // La croix de la puce lieu retire le label sans déplacer la recherche
  // (la carte est toujours centrée sur le lieu — la vider serait incohérent).
  const clearPlace = () => {
    setNear((prev) => (prev ? { ...prev, source: 'pan', label: undefined } : prev));
  };

  // Bandeau hors-ligne : reflète la donnée réellement affichée (favoris ou
  // catalogue paginé). Le hook paginé n'expose pas d'horodatage → pas d'âge.
  const bannerStale = favoritesOnly ? saved.stale : list.stale;
  const bannerStoredAt = favoritesOnly ? saved.storedAt : null;

  // Hors zone pilote : aucun résultat alors qu'aucun filtre n'est actif (à
  // Lyon, la carte est vide). On ramène sur la vallée de Chamonix plutôt que
  // d'afficher un « aucun sentier ne correspond à ces filtres » trompeur.
  const noFilters =
    !query.q &&
    efforts.size === 0 &&
    !favoritesOnly &&
    ranges.length == null &&
    ranges.duration == null &&
    ranges.ascent == null &&
    !loop;
  const showPilotZone = noFilters && !loading && trails.length === 0;
  const goToPilotZone = () => {
    setNear({
      lat: DEFAULT_NEAR.lat,
      lng: DEFAULT_NEAR.lng,
      source: 'place',
      label: t('app.pilotZoneChip'),
    });
    mapHandle.current?.easeTo({ lat: DEFAULT_NEAR.lat, lng: DEFAULT_NEAR.lng }, 11);
  };

  // Pull-to-refresh : rejoue le reload existant sans retomber sur le spinner
  // plein écran (les fantômes ne s'affichent qu'au tout premier chargement).
  // On n'éteint l'indicateur qu'après avoir vu `loading` repasser à false.
  const [refreshing, setRefreshing] = useState(false);
  const refreshSawLoading = useRef(false);
  const reloadList = favoritesOnly ? saved.reload : list.reload;
  const onRefresh = useCallback(() => {
    refreshSawLoading.current = false;
    setRefreshing(true);
    reloadList();
  }, [reloadList]);
  useEffect(() => {
    if (!refreshing) return;
    if (loading) refreshSawLoading.current = true;
    else if (refreshSawLoading.current) setRefreshing(false);
  }, [refreshing, loading]);

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <SearchHeader
          search={search}
          onSearch={setSearch}
          onSelectPlace={selectPlace}
          onSelectTrail={selectTrailSuggestion}
          placeLabel={near?.source === 'place' ? near.label : undefined}
          onClearPlace={clearPlace}
          efforts={efforts}
          onToggleEffort={toggleEffort}
          ranges={ranges}
          onToggleRange={toggleRange}
          loop={loop}
          onToggleLoop={toggleLoop}
          nearActive={near?.source === 'me'}
          onToggleNear={() => void toggleNearMe()}
          favoritesOnly={favoritesOnly}
          onToggleFavorites={
            sessionStatus === 'signedIn'
              ? () => setFavoritesOnly((v) => !v)
              : undefined
          }
        />

        <OfflineBanner stale={bannerStale} storedAt={bannerStoredAt} />

        <View style={styles.content}>
          {mode === 'carte' ? (
            <ExploreMap
              ref={mapHandle}
              trails={mapTrails}
              selectedId={selected?.id ?? null}
              selectedLine={selectedLine}
              onSelect={setSelected}
              onUserMove={onUserMove}
              filters={query}
              userFix={userLocation.fix}
              userOrientation={userLocation.orientation}
              initialCenter={near ? { lat: near.lat, lng: near.lng } : undefined}
            />
          ) : loading && trails.length === 0 && !refreshing ? (
            <View style={styles.listContent}>
              {SKELETON_ROWS.map((k) => (
                <TrailRowSkeleton key={k} />
              ))}
            </View>
          ) : (
            <FlatList
              data={trails}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled"
              onEndReached={favoritesOnly ? undefined : list.loadMore}
              onEndReachedThreshold={0.4}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={theme.blaze}
                  colors={[theme.blaze]}
                />
              }
              ListEmptyComponent={
                // Pendant un pull-to-refresh, la donnée cachée peut se vider une
                // fraction de seconde : ne pas faire clignoter de message vide.
                refreshing ? null : list.error && !list.loading ? (
                  <View style={styles.emptyError}>
                    <ThemedText style={styles.empty}>
                      {t('trails.loadError')}
                    </ThemedText>
                    <Button
                      label={t('trails.retry')}
                      variant="secondary"
                      onPress={list.reload}
                      testID="trails-retry"
                    />
                  </View>
                ) : showPilotZone ? (
                  <PilotZoneEmpty onPress={goToPilotZone} />
                ) : (
                  <ThemedText style={styles.empty}>{t('trails.empty')}</ThemedText>
                )
              }
              ListFooterComponent={
                favoritesOnly ? null : list.loadingMore ? (
                  <View style={styles.listFooter}>
                    <ActivityIndicator size="small" />
                    <ThemedText type="small" themeColor="textSecondary">
                      {t('trails.loadingMore')}
                    </ThemedText>
                  </View>
                ) : list.loadMoreError ? (
                  <View style={styles.listFooter}>
                    <ThemedText type="small" themeColor="textSecondary">
                      {t('trails.loadMoreError')}
                    </ThemedText>
                    <Button
                      label={t('trails.retry')}
                      variant="secondary"
                      size="sm"
                      onPress={list.retryMore}
                      testID="trails-retry-more"
                    />
                  </View>
                ) : null
              }
              renderItem={({ item }) => <TrailRow trail={item} />}
            />
          )}

          {/* Carte d'info du sentier sélectionné (mode carte). */}
          {mode === 'carte' && selected && (
            <ThemedView
              type="backgroundElement"
              style={[styles.selectedCard, { borderColor: theme.contour }]}>
              <View style={styles.selectedHeader}>
                <ThemedText type="subtitle" style={styles.selectedName}>
                  {selected.name}
                </ThemedText>
                <Pressable
                  onPress={() => setSelected(null)}
                  hitSlop={8}
                  testID="explore-close">
                  <CloseIcon size={16} color={theme.textSecondary} />
                </Pressable>
              </View>
              <ThemedText type="small">
                {formatDistanceM(selected.lengthM)}
                {selected.ascentM != null && `  ·  +${selected.ascentM} m`}
                {selected.durationEstMin != null &&
                  `  ·  ${formatHours(selected.durationEstMin)}`}
              </ThemedText>
              <View style={styles.selectedFooter}>
                {selected.effortLevel != null && (
                  <EffortBadge level={selected.effortLevel} />
                )}
                {selectedDetail.loading && <ActivityIndicator size="small" />}
                <Link href={`/sentier/${selected.slug}`} asChild>
                  <Button
                    label={t('trails.viewTrail')}
                    size="sm"
                    style={styles.viewButton}
                    testID="explore-view-trail"
                  />
                </Link>
              </View>
            </ThemedView>
          )}

          {/* Hors zone pilote (mode carte) : la carte est vide et muette — on
              propose de revenir sur la vallée de Chamonix. Même carte flottante
              que la fiche d'un sentier sélectionné. */}
          {mode === 'carte' && showPilotZone && !selected && (
            <ThemedView
              type="backgroundElement"
              style={[styles.selectedCard, { borderColor: theme.contour }]}>
              <ThemedText type="subtitle">{t('app.pilotZoneTitle')}</ThemedText>
              <Button
                label={t('app.pilotZoneCta')}
                size="sm"
                style={styles.pilotButton}
                onPress={goToPilotZone}
                testID="pilot-zone-cta"
              />
            </ThemedView>
          )}

          {/* Bascule liste/carte, flottante au-dessus de la barre d'onglets. */}
          <Button
            label={mode === 'carte' ? t('trails.showList') : t('trails.showMap')}
            variant="ink"
            size="sm"
            style={styles.modeToggle}
            onPress={() => setMode((m) => (m === 'carte' ? 'liste' : 'carte'))}
            testID="explore-toggle-mode"
          />
        </View>
      </SafeAreaView>
    </ThemedView>
  );
}

function SearchHeader(props: {
  search: string;
  onSearch: (value: string) => void;
  onSelectPlace: (place: Place) => void;
  onSelectTrail: (trail: TrailSummary) => void;
  /** Lieu actif (source 'place') — affiché en puce retirable. */
  placeLabel?: string;
  onClearPlace: () => void;
  efforts: Set<number>;
  onToggleEffort: (level: number) => void;
  /** Tranches dimensionnelles actives (index dans les tableaux `@epa/core`). */
  ranges: Ranges;
  onToggleRange: (dimension: RangeDimension, index: number) => void;
  loop: boolean;
  onToggleLoop: () => void;
  nearActive: boolean;
  onToggleNear: () => void;
  favoritesOnly: boolean;
  onToggleFavorites?: () => void;
}) {
  const colors = useTheme();
  const [focused, setFocused] = useState(false);

  return (
    <View style={[styles.header, { borderBottomColor: colors.contour }]}>
      {/* zIndex : le panneau de suggestions flotte au-dessus des puces et de
          la carte, sans être rogné par le header. */}
      <View style={styles.searchWrap}>
        <TextInput
          style={[
            styles.search,
            {
              backgroundColor: colors.backgroundElement,
              color: colors.text,
              borderColor: colors.contour,
            },
          ]}
          placeholder={t('trails.searchPlaceholder')}
          placeholderTextColor={colors.textSecondary}
          value={props.search}
          onChangeText={props.onSearch}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          autoCorrect={false}
          testID="trails-search"
        />
        {focused && (
          <SearchSuggestions
            query={props.search}
            onSelectPlace={props.onSelectPlace}
            onSelectTrail={props.onSelectTrail}
          />
        )}
      </View>
      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={styles.chipsRow}
        contentContainerStyle={styles.chipsContent}
        data={EFFORT_FILTERS}
        keyExtractor={(level) => String(level)}
        ListHeaderComponent={
          <View style={styles.headerChips}>
            {props.placeLabel != null && (
              <Chip
                label={props.placeLabel}
                active
                showClear
                onPress={props.onClearPlace}
                accessibilityLabel={t('search.clearPlace')}
                testID="chip-place"
              />
            )}
            <Chip
              label={t('trails.aroundMe')}
              active={props.nearActive}
              onPress={props.onToggleNear}
              testID="chip-near-me"
            />
            {props.onToggleFavorites && (
              <Chip
                label={t('trails.favoritesOnly')}
                active={props.favoritesOnly}
                onPress={props.onToggleFavorites}
                testID="chip-favorites"
              />
            )}
          </View>
        }
        renderItem={({ item: level }) => (
          <Chip
            label={`${level} · ${t(`trails.effortLabels.${level - 1}`)}`}
            active={props.efforts.has(level)}
            onPress={() => props.onToggleEffort(level)}
            testID={`chip-effort-${level}`}
          />
        )}
      />
      {/* Seconde rangée : tranches dimensionnelles (distance/durée/D+,
          single-select par dimension) + boucle. Même carte→liste que
          l'effort ci-dessus, via `filters` sur ExploreMap. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={styles.chipsRow}
        contentContainerStyle={styles.chipsContent}>
        <ThemedText type="small" themeColor="textSecondary">
          {t('trails.filterDistance')}
        </ThemedText>
        {LENGTH_RANGES.map((range, i) => (
          <Chip
            key={range.key}
            label={t(`trails.lengthRanges.${i}`)}
            active={props.ranges.length === i}
            onPress={() => props.onToggleRange('length', i)}
            testID={`chip-length-${i}`}
          />
        ))}
        <ThemedText type="small" themeColor="textSecondary">
          {t('trails.filterDuration')}
        </ThemedText>
        {DURATION_RANGES.map((range, i) => (
          <Chip
            key={range.key}
            label={t(`trails.durationRanges.${i}`)}
            active={props.ranges.duration === i}
            onPress={() => props.onToggleRange('duration', i)}
            testID={`chip-duration-${i}`}
          />
        ))}
        <ThemedText type="small" themeColor="textSecondary">
          {t('trails.filterAscent')}
        </ThemedText>
        {ASCENT_RANGES.map((range, i) => (
          <Chip
            key={range.key}
            label={t(`trails.ascentRanges.${i}`)}
            active={props.ranges.ascent === i}
            onPress={() => props.onToggleRange('ascent', i)}
            testID={`chip-ascent-${i}`}
          />
        ))}
        <Chip
          label={t('trails.filterLoop')}
          active={props.loop}
          onPress={props.onToggleLoop}
          testID="chip-loop"
        />
      </ScrollView>
    </View>
  );
}

function Chip({
  label,
  active,
  onPress,
  testID,
  accessibilityLabel,
  showClear = false,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  testID?: string;
  accessibilityLabel?: string;
  /** Croix à droite du libellé : le tap retire le filtre (chip « lieu »). */
  showClear?: boolean;
}) {
  const colors = useTheme();
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: active }}
      style={[
        styles.chip,
        active
          ? { backgroundColor: INK_SOLID, borderColor: INK_SOLID }
          : { backgroundColor: colors.backgroundElement, borderColor: colors.contour },
      ]}>
      <ThemedText
        type="small"
        style={active ? styles.chipLabelActive : undefined}
        themeColor={active ? undefined : 'textSecondary'}>
        {label}
      </ThemedText>
      {showClear && <CloseIcon size={12} color={active ? ON_INK : colors.textSecondary} />}
    </Pressable>
  );
}

function formatHours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  return `${h} h ${String(minutes % 60).padStart(2, '0')}`;
}

/** Message d'aide (mode liste) quand on explore hors de la zone pilote. */
function PilotZoneEmpty({ onPress }: { onPress: () => void }) {
  return (
    <View style={styles.pilotEmpty}>
      <ThemedText type="subtitle" style={styles.pilotCentered}>
        {t('app.pilotZoneTitle')}
      </ThemedText>
      <Button
        label={t('app.pilotZoneCta')}
        variant="secondary"
        onPress={onPress}
        testID="pilot-zone-cta"
      />
    </View>
  );
}

const CHIP_HEIGHT = 34;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  header: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    gap: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
    // Le panneau de suggestions déborde du header : au-dessus de la carte.
    zIndex: 10,
  },
  searchWrap: {
    position: 'relative',
    zIndex: 20,
  },
  search: {
    borderRadius: Radii.field,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: 10,
    fontSize: 15,
  },
  listFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.three,
  },
  chipsRow: {
    height: CHIP_HEIGHT,
    flexGrow: 0,
    marginBottom: Spacing.two,
  },
  chipsContent: {
    gap: Spacing.two,
    alignItems: 'center',
  },
  headerChips: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  chip: {
    height: CHIP_HEIGHT - 4,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipLabelActive: {
    color: ON_INK,
  },
  content: {
    flex: 1,
  },
  empty: {
    textAlign: 'center',
    marginTop: Spacing.six,
  },
  emptyError: {
    alignItems: 'center',
    gap: Spacing.three,
  },
  pilotEmpty: {
    marginTop: Spacing.six,
    gap: Spacing.three,
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
  },
  pilotCentered: {
    textAlign: 'center',
  },
  pilotButton: {
    marginTop: Spacing.two,
  },
  listContent: {
    paddingHorizontal: Spacing.three,
    gap: Spacing.two,
    paddingBottom: BottomTabInset + Spacing.six,
  },
  selectedCard: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    // Au-dessus du bord HAUT du bouton « Liste » (36 = hauteur Button sm).
    bottom: BottomTabInset + Spacing.six + 36 + Spacing.two,
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.one,
    shadowColor: '#000000', // fixe : ombre portée
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 5,
  },
  selectedHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  selectedName: {
    flex: 1,
  },
  selectedFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: 2,
  },
  viewButton: {
    marginLeft: 'auto',
  },
  modeToggle: {
    position: 'absolute',
    alignSelf: 'center',
    bottom: BottomTabInset + Spacing.six,
    shadowColor: '#000000', // fixe : ombre portée
    shadowOpacity: 0.3,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 5,
  },
});
