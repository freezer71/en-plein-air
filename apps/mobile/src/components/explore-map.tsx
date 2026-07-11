import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { LatLng } from '@epa/core';
import { EFFORT_LEVELS } from '@/components/effort-badge';
import { MapStyleToggle } from '@/components/map-style-toggle';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import type { TrailSummary } from '@/features/trails/api';
import { MAP_STYLES, useMapStyle } from '@/lib/map-styles';

let maplibre: typeof import('@maplibre/maplibre-react-native') | null = null;
try {
  maplibre = require('@maplibre/maplibre-react-native');
} catch {
  maplibre = null;
}

interface ExploreMapProps {
  trails: TrailSummary[];
  selectedId: string | null;
  /** Tracé du sentier sélectionné (chargé au clic uniquement). */
  selectedLine: LatLng[];
  onSelect: (trail: TrailSummary) => void;
  /** Appelé à la fin d'un déplacement utilisateur, avec le centre [lng, lat]. */
  onUserMove: (center: [number, number]) => void;
  /** Position de l'utilisateur (null tant que permission/fix manquent). */
  userFix?: LatLng | null;
  /** Orientation du téléphone en degrés (carte nord en haut → absolue). */
  userOrientation?: number | null;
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
  userFix,
  userOrientation,
}: ExploreMapProps) {
  const markers = useMemo(
    () => trails.filter((t) => t.startLat != null && t.startLng != null),
    [trails],
  );
  const styleId = useMapStyle((s) => s.styleId);

  if (!maplibre) {
    return (
      <ThemedView style={styles.fallback}>
        <ThemedText type="small" style={styles.fallbackText}>
          Carte indisponible dans Expo Go — utilisez un dev build.
        </ThemedText>
      </ThemedView>
    );
  }

  const { Map: MapLibreMap, Camera, Marker, GeoJSONSource, Layer } = maplibre;

  return (
    <View style={styles.wrap}>
      <MapLibreMap
        style={styles.map}
        mapStyle={MAP_STYLES[styleId].url}
        onRegionDidChange={(event) => {
          const { userInteraction, center } = event.nativeEvent;
          if (userInteraction) {
            onUserMove(center as [number, number]);
          }
        }}>
        <Camera initialViewState={{ center: [6.8694, 45.9237], zoom: 11 }} />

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
            taps — une annotation recouvrirait la pilule d'un sentier qui
            démarre au même endroit et intercepterait sa sélection. */}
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
            <Layer
              id="user-halo"
              type="circle"
              paint={{
                'circle-radius': 9,
                'circle-color': '#ffffff',
                'circle-opacity': 0.95,
              }}
            />
            <Layer
              id="user-dot"
              type="circle"
              paint={{ 'circle-radius': 6, 'circle-color': '#1e3a2b' }}
            />
            {userOrientation != null && (
              <Layer
                id="user-heading"
                type="circle"
                paint={{
                  'circle-radius': 3,
                  'circle-color': '#1e3a2b',
                  'circle-stroke-width': 1.5,
                  'circle-stroke-color': '#ffffff',
                  // Point de cap : décalage en PIXELS dans la direction du
                  // téléphone (repère carte → indépendant du zoom).
                  'circle-translate': [
                    Math.round(Math.sin((userOrientation * Math.PI) / 180) * 13),
                    Math.round(-Math.cos((userOrientation * Math.PI) / 180) * 13),
                  ],
                  'circle-translate-anchor': 'map',
                }}
              />
            )}
          </GeoJSONSource>
        )}

        {markers.map((trail) => {
          const active = trail.id === selectedId;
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
    borderColor: '#ffffff',
    shadowColor: '#000000',
    shadowOpacity: 0.3,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  pillActive: {
    transform: [{ scale: 1.15 }],
  },
  pillText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
});
