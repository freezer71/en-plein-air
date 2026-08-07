import type {
  CameraRef,
  MapRef,
  PressEventWithFeatures,
} from '@maplibre/maplibre-react-native';
import { useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { type NativeSyntheticEvent, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatKmValue, haversineDistance, type LatLng } from '@epa/core';
import { EFFORT_LEVELS } from '@/components/effort-badge';
import { MapControls } from '@/components/map-controls';
import { MapStyleToggle } from '@/components/map-style-toggle';
import { TerrainLayer } from '@/components/terrain-layer';
import { ZonesLayer } from '@/components/zones-layer';
import { ZonesLegend } from '@/components/zones-legend';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ZoneInfoSheet } from '@/components/zone-info-sheet';
import { Spacing } from '@/constants/theme';
import { useViewportTrails, type BBoxFilters, type TrailSummary } from '@/features/trails/api';
import type { ZoneBounds } from '@/features/zones/api';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { t } from '@/lib/i18n';
import { mapLabelFont, mapStyleUrl, useMapStyle } from '@/lib/map-styles';

let maplibre: typeof import('@maplibre/maplibre-react-native') | null = null;
try {
  maplibre = require('@maplibre/maplibre-react-native');
} catch {
  maplibre = null;
}

/** Avale le rejet d'une animation caméra interrompue (écran quitté). */
function swallow(result: unknown): void {
  void (result as Promise<unknown> | undefined)?.catch?.(() => {});
}

/** Rayon supposé avant le premier événement carte (≈ viewport au zoom 11). */
const DEFAULT_RADIUS_M = 10_000;

export interface ExploreMapHandle {
  /** Glisse la caméra vers un point (sélection d'un lieu dans la recherche). */
  easeTo: (center: LatLng, zoomLevel?: number) => void;
}

interface ExploreMapProps {
  trails: TrailSummary[];
  selectedId: string | null;
  /** Tracé du sentier sélectionné (chargé au clic uniquement). */
  selectedLine: LatLng[];
  onSelect: (trail: TrailSummary) => void;
  /**
   * Appelé à la fin d'un déplacement utilisateur avec le centre et le rayon
   * couvrant le viewport (demi-diagonale) — la recherche suit la carte.
   * `recentered` distingue le bouton de recentrage (recherche « autour de
   * moi ») d'un simple déplacement de la carte.
   */
  onUserMove: (move: {
    lat: number;
    lng: number;
    radiusM: number;
    recentered?: boolean;
  }) => void;
  /** Filtres actifs (tranches + boucle), relayés à la couche d'emprise. */
  filters?: BBoxFilters;
  /** Position de l'utilisateur (null tant que permission/fix manquent). */
  userFix?: LatLng | null;
  /** Orientation du téléphone en degrés (carte nord en haut → absolue). */
  userOrientation?: number | null;
  /** Centre initial de la caméra (défaut : Chamonix). */
  initialCenter?: LatLng;
  /** Poignée impérative (recentrage sur un lieu choisi). */
  ref?: Ref<ExploreMapHandle>;
}

/**
 * Carte d'exploration façon Airbnb : un marqueur-pilule au départ de chaque
 * sentier (kilométrage, couleur = difficulté) ; le tracé ne s'affiche qu'à
 * la sélection.
 */
export function ExploreMap({
  trails,
  selectedId,
  selectedLine,
  onSelect,
  onUserMove,
  filters,
  userFix,
  userOrientation,
  initialCenter,
  ref,
}: ExploreMapProps) {
  const markers = useMemo(
    () => trails.filter((t) => t.startLat != null && t.startLng != null),
    [trails],
  );
  const styleId = useMapStyle((s) => s.styleId);
  const scheme = useColorScheme();
  const dark = scheme === 'dark';
  const cameraRef = useRef<CameraRef>(null);
  const mapRef = useRef<MapRef>(null);
  // Rayon du dernier viewport connu : le recentrage sur la position (easeTo,
  // pas une interaction) réutilise cette valeur pour relancer la recherche.
  const lastRadiusM = useRef(DEFAULT_RADIUS_M);

  // Emprise courante servie à la couche zones, suivie à chaque fin de
  // déplacement (le snap 0,5° du hook absorbe les micro-mouvements).
  const [regionBounds, setRegionBounds] = useState<ZoneBounds>(() => {
    const c = initialCenter ?? { lat: 45.9237, lng: 6.8694 };
    return { west: c.lng - 0.15, south: c.lat - 0.15, east: c.lng + 0.15, north: c.lat + 0.15 };
  });

  // Sentiers de l'emprise (couche points) : suit la carte, dédup avec les
  // pilules de la recherche courante.
  const viewportTrails = useViewportTrails(regionBounds, filters);
  const pillIds = useMemo(() => new Set(markers.map((m) => m.id)), [markers]);
  const viewportFeatures = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: viewportTrails
        .filter((t) => !pillIds.has(t.id) && t.startLat != null && t.startLng != null)
        .map((t) => ({
          type: 'Feature' as const,
          properties: {
            id: t.id,
            effortLevel: t.effortLevel ?? 3,
            // Précalculés pour la couche pilules (zoom ≥ 10) : même lecture
            // que les pilules-marqueurs de la recherche (virgule française).
            label: `${formatKmValue(t.lengthM)} km`,
            lengthM: t.lengthM,
          },
          geometry: {
            type: 'Point' as const,
            coordinates: [t.startLng!, t.startLat!],
          },
        })),
    }),
    [viewportTrails, pillIds],
  );

  /** Appui sur un point : même mécanisme que ZonesLayer (onPress de la
   *  source, features du natif) — sélection identique à une pilule. */
  const handleViewportTrailPress = (event: NativeSyntheticEvent<PressEventWithFeatures>) => {
    const id = event.nativeEvent.features[0]?.properties?.id as string | undefined;
    const trail = viewportTrails.find((t) => t.id === id);
    if (trail) onSelect(trail);
  };

  useImperativeHandle(ref, () => ({
    easeTo: (center: LatLng, zoomLevel?: number) => {
      swallow(
        cameraRef.current?.easeTo({
          center: [center.lng, center.lat],
          ...(zoomLevel != null ? { zoom: zoomLevel } : {}),
          duration: 600,
        }),
      );
    },
  }));

  if (!maplibre) {
    return (
      <ThemedView style={styles.fallback}>
        <ThemedText type="small" style={styles.fallbackText}>
          {t('map.unavailable')}
        </ThemedText>
      </ThemedView>
    );
  }

  const { Map: MapLibreMap, Camera, Marker, GeoJSONSource, Layer, Images } = maplibre;

  const zoomBy = (delta: number) => {
    void (async () => {
      const current = await mapRef.current?.getZoom();
      if (current != null) {
        swallow(cameraRef.current?.zoomTo(current + delta, { duration: 250 }));
      }
    })();
  };

  const recenter = userFix
    ? () => {
        swallow(
          cameraRef.current?.easeTo({
            center: [userFix.lng, userFix.lat],
            duration: 600,
          }),
        );
        // easeTo n'est pas une interaction utilisateur → onRegionDidChange ne
        // relancera pas la recherche : on notifie explicitement le parent.
        onUserMove({
          lat: userFix.lat,
          lng: userFix.lng,
          radiusM: lastRadiusM.current,
          recentered: true,
        });
      }
    : undefined;

  return (
    <View style={styles.wrap}>
      <MapLibreMap
        ref={mapRef}
        style={styles.map}
        mapStyle={mapStyleUrl(styleId, dark)}
        // Voir trail-map.tsx : le logo n'est pas exigé par la licence MIT du
        // wrapper ; le bouton d'attribution des données, lui, reste affiché.
        logo={false}
        onRegionDidChange={(event) => {
          const { userInteraction, center, bounds } = event.nativeEvent;
          // Rayon = demi-diagonale du viewport : plus on dézoome, plus la
          // recherche porte loin (le serveur plafonne à 100 km). Mémorisé à
          // chaque événement, interactions comme animations (zoomTo…).
          const [west, south, east, north] = bounds;
          lastRadiusM.current =
            haversineDistance({ lat: south, lng: west }, { lat: north, lng: east }) / 2;
          setRegionBounds({ west, south, east, north });
          if (userInteraction) {
            const [lng, lat] = center;
            onUserMove({ lat, lng, radiusM: lastRadiusM.current });
          }
        }}>
        <Camera
          ref={cameraRef}
          initialViewState={{
            center: initialCenter ? [initialCenter.lng, initialCenter.lat] : [6.8694, 45.9237],
            zoom: 11,
          }}
        />

        {/* Images de style : puck d'orientation + 5 pilules d'effort (couche
            symbol `viewport-trails-pills` ci-dessous, zoom serré). */}
        <Images
          images={{
            'fleche-cap': require('@/assets/images/fleche-cap.png'),
            'pilule-effort-1': require('@/assets/images/pilule-effort-1.png'),
            'pilule-effort-2': require('@/assets/images/pilule-effort-2.png'),
            'pilule-effort-3': require('@/assets/images/pilule-effort-3.png'),
            'pilule-effort-4': require('@/assets/images/pilule-effort-4.png'),
            'pilule-effort-5': require('@/assets/images/pilule-effort-5.png'),
          }}
        />

        {/* Relief ombré + tamis sombre, montés en premier → sous le tracé. */}
        <TerrainLayer />

        {/* Zones réglementées bivouac : au-dessus du relief, sous le tracé. */}
        <ZonesLayer bounds={regionBounds} />

        {/* Sentiers de l'emprise : points colorés par effort en dessous du
            zoom 10, pilules étiquetées « x,x km » à partir du zoom 10 (même
            lecture que les pilules-marqueurs de la recherche). Tap →
            sélection identique quelle que soit la couche touchée. */}
        <GeoJSONSource
          id="viewport-trails"
          data={viewportFeatures}
          onPress={handleViewportTrailPress}>
          {/* fixe : halo blanc + point couleur d'effort (rendu carto, hors thème) */}
          <Layer
            id="viewport-trails-halo"
            type="circle"
            maxzoom={10}
            paint={{ 'circle-radius': 7, 'circle-color': '#ffffff', 'circle-opacity': 0.9 }}
          />
          <Layer
            id="viewport-trails-dots"
            type="circle"
            maxzoom={10}
            paint={{
              'circle-radius': 5,
              'circle-color': [
                'match',
                ['get', 'effortLevel'],
                1, EFFORT_LEVELS[1]!.bg,
                2, EFFORT_LEVELS[2]!.bg,
                3, EFFORT_LEVELS[3]!.bg,
                4, EFFORT_LEVELS[4]!.bg,
                5, EFFORT_LEVELS[5]!.bg,
                EFFORT_LEVELS[3]!.bg,
              ],
            }}
          />
          {/* Inconditionnelle (pas le piège des `key` documenté plus bas pour
              user-location) : cette couche est toujours montée, seul son
              `minzoom` en contrôle l'affichage — aucune bascule de type de
              calque à un même index d'enfant. */}
          <Layer
            id="viewport-trails-pills"
            type="symbol"
            minzoom={10}
            layout={{
              'icon-image': [
                'match',
                ['get', 'effortLevel'],
                1, 'pilule-effort-1',
                2, 'pilule-effort-2',
                3, 'pilule-effort-3',
                4, 'pilule-effort-4',
                5, 'pilule-effort-5',
                'pilule-effort-3',
              ],
              'icon-text-fit': 'both',
              'icon-text-fit-padding': [3, 8, 3, 8],
              'text-field': ['get', 'label'],
              'text-size': 12,
              'text-font': mapLabelFont(styleId),
              // Pas de icon/text-allow-overlap : les collisions masquent des
              // pilules plutôt que de les superposer illisibles. Les plus
              // longs sentiers gagnent la place (mêmes têtes d'affiche qu'au
              // dézoom, cf. web `trails-bbox-layer.ts`).
              'symbol-sort-key': ['*', -1, ['get', 'lengthM']],
            }}
            paint={{
              /* fixe : texte blanc sur capsule pleine couleur, hors thème */
              'text-color': '#ffffff',
            }}
          />
        </GeoJSONSource>

        {selectedLine.length >= 2 && (
          <GeoJSONSource
            id="selected-trail"
            data={{
              type: 'Feature',
              properties: {},
              geometry: {
                type: 'LineString',
                coordinates: selectedLine.map((p) => [p.lng, p.lat]),
              },
            }}>
            {/* fixe : tracé du sentier sélectionné (rendu carto) — halo blanc +
                rouge balisage, lisibles sur fond clair comme sombre, hors thème. */}
            <Layer
              id="selected-casing"
              type="line"
              paint={{ 'line-color': '#ffffff', 'line-width': 7, 'line-opacity': 0.9 }}
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            />
            <Layer
              id="selected-line"
              type="line"
              paint={{ 'line-color': '#c0331b', 'line-width': 4 }}
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            />
          </GeoJSONSource>
        )}

        {/* Position + orientation de l'utilisateur en CALQUES de carte (pas
            en Marker) : toujours rendus sous les pilules et transparents aux
            taps, y compris le calque symbol de la flèche de cap — une
            annotation recouvrirait la pilule d'un sentier qui démarre au
            même endroit et intercepterait sa sélection. */}
        {userFix && (
          <GeoJSONSource
            id="user-location"
            data={{
              type: 'Feature',
              properties: {},
              geometry: {
                type: 'Point',
                coordinates: [userFix.lng, userFix.lat],
              },
            }}>
            {/* fixe : point GPS (rendu carto) — halo blanc et disque encre
                identiques clair/sombre, lisibles sur tout fond. */}
            {/* Les `key` ci-dessous sont un garde-fou anti-crash : `GeoJSONSource`
                filtre ses enfants falsy AVANT `Children.map`, donc à la bascule
                null↔cap les `Layer` restants se ré-indexent et React réutiliserait
                par position une instance de calque avec un autre `id` —
                `useFrozenId` de MapLibre jette (« Render Error: id cannot be
                changed »). Les `key` stables forcent un démontage/montage propre
                à la place. Conditions dupliquées par calque plutôt qu'un Fragment
                autour de la source : un Fragment recevrait la prop `source`, pas
                les `Layer`. */}
            {userOrientation == null && (
              <Layer
                key="user-halo"
                id="user-halo"
                type="circle"
                paint={{
                  'circle-radius': 9,
                  'circle-color': '#ffffff',
                  'circle-opacity': 0.95,
                }}
              />
            )}
            {userOrientation == null && (
              <Layer
                key="user-dot"
                id="user-dot"
                type="circle"
                paint={{ 'circle-radius': 6, 'circle-color': '#1e3a2b' }}
              />
            )}
            {userOrientation != null && (
              <Layer
                key="user-puck"
                id="user-puck"
                type="symbol"
                layout={{
                  'icon-image': 'fleche-cap',
                  'icon-rotate': userOrientation, // degrés horaires depuis le nord
                  'icon-rotation-alignment': 'map', // reste juste si la carte est pivotée
                  'icon-pitch-alignment': 'map',
                  'icon-allow-overlap': true,
                  'icon-ignore-placement': true,
                }}
              />
            )}
          </GeoJSONSource>
        )}

        {markers.map((trail) => {
          const active = trail.id === selectedId;
          // fixe : marqueur carto — la couleur encode la difficulté (échelle
          // d'effort), l'état actif passe en encre. Volontairement hors thème
          // pour rester constant par-dessus les fonds clair comme sombre.
          const color = EFFORT_LEVELS[trail.effortLevel ?? 3]?.bg ?? '#b26a00';
          return (
            <Marker
              key={trail.id}
              lngLat={[trail.startLng!, trail.startLat!]}>
              <Pressable
                onPress={() => onSelect(trail)}
                testID={`marker-${trail.slug}`}>
                <View
                  style={[
                    styles.pill,
                    { backgroundColor: active ? '#1e3a2b' : color },
                    active && styles.pillActive,
                  ]}>
                  <Text style={styles.pillText}>
                    {(trail.lengthM / 1000).toFixed(1).replace('.', ',')} km
                  </Text>
                </View>
              </Pressable>
            </Marker>
          );
        })}
      </MapLibreMap>
      <MapStyleToggle />
      {/* Relevée au-dessus de la tab bar flottante ET du wordmark MapLibre
          (dont le haut affleure ~132 pt sur cet écran). */}
      <ZonesLegend bottom={140} />
      <MapControls
        onZoomIn={() => zoomBy(1)}
        onZoomOut={() => zoomBy(-1)}
        onRecenter={recenter}
      />
      {/* Feuille des zones réglementées, ouverte par un appui sur un polygone. */}
      <ZoneInfoSheet />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
  },
  map: {
    flex: 1,
  },
  fallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
  },
  fallbackText: {
    textAlign: 'center',
  },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1.5,
    borderColor: '#ffffff', // fixe : liseré blanc du marqueur (détache la pilule du fond)
    shadowColor: '#000000', // fixe : ombre portée, noire quel que soit le thème
    shadowOpacity: 0.3,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  pillActive: {
    transform: [{ scale: 1.15 }],
  },
  pillText: {
    color: '#ffffff', // fixe : texte blanc sur aplat de difficulté (marqueur carto)
    fontSize: 12,
    fontWeight: '700',
  },
});
