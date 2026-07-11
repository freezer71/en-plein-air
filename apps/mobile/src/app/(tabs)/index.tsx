import * as Location from 'expo-location';
import { Link, router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  useColorScheme,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EffortBadge } from '@/components/effort-badge';
import { Button } from '@/components/ui/button';
import { ExploreMap } from '@/components/explore-map';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TrailRow } from '@/components/trail-row';
import { BottomTabInset, Colors, INK_SOLID, Radii, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { loadActiveOuting } from '@/features/outing/active-outing';
import { useTheme } from '@/hooks/use-theme';
import { useUserLocation } from '@/hooks/use-user-location';
import {
  toPolyline,
  useSavedTrails,
  useTrail,
  useTrails,
  type TrailSummary,
} from '@/features/trails/api';
import { t } from '@/lib/i18n';

const EFFORT_FILTERS = [1, 2, 3, 4, 5];

// Reprise de sortie : une seule vérification par démarrage à froid.
let resumeChecked = false;

/**
 * Écran Explorer façon Airbnb : la carte EST la recherche. Marqueurs au
 * départ de chaque sentier, tracé au clic, bascule liste/carte, re-recherche
 * quand on déplace la carte.
 */
export default function ExplorerScreen() {
  const theme = useTheme();
  // Position + orientation du téléphone, affichées sur la carte.
  const userLocation = useUserLocation();
  const sessionStatus = useSession((s) => s.status);

  // Une sortie était en cours à la fermeture de l'app → reprendre le
  // guidage directement sur le bon sentier.
  useEffect(() => {
    if (resumeChecked) return;
    resumeChecked = true;
    const active = loadActiveOuting();
    if (active) router.push(`/sortie/${active.slug}`);
  }, []);

  const [mode, setMode] = useState<'carte' | 'liste'>('carte');
  const [search, setSearch] = useState('');
  const [efforts, setEfforts] = useState<Set<number>>(new Set());
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [near, setNear] = useState<{ lat: number; lng: number } | undefined>();
  const [selected, setSelected] = useState<TrailSummary | null>(null);
  const moveDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const query = useMemo(
    () => ({ q: search.trim() || undefined, efforts: [...efforts], near }),
    [search, efforts, near],
  );
  const all = useTrails(query);
  const saved = useSavedTrails(favoritesOnly && sessionStatus === 'signedIn');

  // Le tracé n'est chargé qu'au clic sur un marqueur.
  const selectedDetail = useTrail(selected?.slug ?? '');
  const selectedLine = useMemo(
    () =>
      selected && selectedDetail.data ? toPolyline(selectedDetail.data.geometry) : [],
    [selected, selectedDetail.data],
  );

  const trails = useMemo(() => {
    const base = favoritesOnly ? (saved.data ?? []) : (all.data ?? []);
    if (!favoritesOnly) return base;
    return base.filter(
      (trail) =>
        (!query.q || trail.name.toLowerCase().includes(query.q.toLowerCase())) &&
        (efforts.size === 0 ||
          (trail.effortLevel != null && efforts.has(trail.effortLevel))),
    );
  }, [favoritesOnly, all.data, saved.data, query.q, efforts]);

  const loading = favoritesOnly ? saved.loading : all.loading;

  const toggleEffort = (level: number) => {
    setEfforts((prev) => {
      const next = new Set(prev);
      if (next.has(level)) next.delete(level);
      else next.add(level);
      return next;
    });
  };

  const toggleNearMe = async () => {
    if (near) {
      setNear(undefined);
      return;
    }
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return;
    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    setNear({ lat: pos.coords.latitude, lng: pos.coords.longitude });
  };

  // Airbnb-style : déplacer la carte relance la recherche autour du centre.
  const onUserMove = ([lng, lat]: [number, number]) => {
    if (moveDebounce.current) clearTimeout(moveDebounce.current);
    moveDebounce.current = setTimeout(() => setNear({ lat, lng }), 500);
  };

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <SearchHeader
          search={search}
          onSearch={setSearch}
          efforts={efforts}
          onToggleEffort={toggleEffort}
          nearActive={near != null}
          onToggleNear={() => void toggleNearMe()}
          favoritesOnly={favoritesOnly}
          onToggleFavorites={
            sessionStatus === 'signedIn'
              ? () => setFavoritesOnly((v) => !v)
              : undefined
          }
        />

        <View style={styles.content}>
          {mode === 'carte' ? (
            <ExploreMap
              trails={trails}
              selectedId={selected?.id ?? null}
              selectedLine={selectedLine}
              onSelect={setSelected}
              onUserMove={onUserMove}
              userFix={userLocation.fix}
              userOrientation={userLocation.orientation}
            />
          ) : loading ? (
            <ActivityIndicator style={styles.loader} />
          ) : (
            <FlatList
              data={trails}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <ThemedText style={styles.empty}>{t('trails.empty')}</ThemedText>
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
                  <ThemedText type="small" themeColor="textSecondary">
                    ✕
                  </ThemedText>
                </Pressable>
              </View>
              <ThemedText type="small">
                {(selected.lengthM / 1000).toFixed(1)} km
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
  efforts: Set<number>;
  onToggleEffort: (level: number) => void;
  nearActive: boolean;
  onToggleNear: () => void;
  favoritesOnly: boolean;
  onToggleFavorites?: () => void;
}) {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];

  return (
    <View style={[styles.header, { borderBottomColor: colors.contour }]}>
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
        autoCorrect={false}
        testID="trails-search"
      />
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
    </View>
  );
}

function Chip({
  label,
  active,
  onPress,
  testID,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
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
    </Pressable>
  );
}

function formatHours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  return `${h} h ${String(minutes % 60).padStart(2, '0')}`;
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
  },
  search: {
    borderRadius: Radii.field,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: 10,
    fontSize: 15,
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
    justifyContent: 'center',
  },
  chipLabelActive: {
    color: '#ffffff',
  },
  content: {
    flex: 1,
  },
  loader: {
    marginTop: Spacing.six,
  },
  empty: {
    textAlign: 'center',
    marginTop: Spacing.six,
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
    bottom: BottomTabInset + Spacing.six + Spacing.five,
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.one,
    shadowColor: '#000000',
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
    shadowColor: '#000000',
    shadowOpacity: 0.3,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 5,
  },
});
