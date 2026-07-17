import type { CameraRef, MapRef } from '@maplibre/maplibre-react-native';
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { angleDelta, type LatLng } from '@epa/core';
import { MapControls } from '@/components/map-controls';
import { MapStyleToggle } from '@/components/map-style-toggle';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { UserPuck } from '@/components/user-puck';
import { Spacing } from '@/constants/theme';
import { polylineBounds } from '@/features/trails/api';
import { MAP_STYLES, useMapStyle } from '@/lib/map-styles';

/**
 * Le module natif MapLibre n'existe pas dans Expo Go : chargement défensif
 * avec repli explicite (l'app complète tourne en dev build).
 */
let maplibre: typeof import('@maplibre/maplibre-react-native') | null = null;
try {
  maplibre = require('@maplibre/maplibre-react-native');
} catch {
  maplibre = null;
}

export function isMapAvailable(): boolean {
  return maplibre !== null;
}

interface TrailMapProps {
  /** Tracé à afficher (vide → carte seule). */
  line: LatLng[];
  /** Centre initial si pas de tracé. */
  center?: [number, number];
  zoom?: number;
  /** Appui long sur la carte (poser un checkpoint). */
  onLongPress?: (lngLat: { lat: number; lng: number }) => void;
  /**
   * Position GPS de l'utilisateur (guidage) : affiche le point de position,
   * le bouton recentrer, et engage le suivi automatique de la caméra
   * (coupé dès que la carte est déplacée à la main).
   */
  userFix?: LatLng | null;
  /**
   * Orientation de l'utilisateur en degrés (boussole ou cap GPS) : le point
   * de position devient un pointeur orienté (carte nord en haut).
   */
  userCourse?: number | null;
  /**
   * Point à surligner au-dessus du tracé (ex. scrub du profil altimétrique) :
   * petit disque rouge du balisage cerclé de blanc. La piste Carte livrera la
   * vraie implémentation ; contrat minimal ici.
   */
  highlightPoint?: { lat: number; lng: number } | null;
  children?: ReactNode;
}

/** Marqueur MapLibre null-safe (repli Expo Go sans module natif). */
export function MapMarker({
  lngLat,
  children,
}: {
  lngLat: [number, number];
  children: ReactElement;
}) {
  if (!maplibre) return null;
  const { Marker } = maplibre;
  return <Marker lngLat={lngLat}>{children}</Marker>;
}

/** Ligne GeoJSON null-safe (ex. retour au point : pointillé user→marqueur). */
export function MapLine({
  id,
  coordinates,
  color,
  dashed,
}: {
  id: string;
  coordinates: [number, number][];
  color: string;
  dashed?: boolean;
}) {
  if (!maplibre || coordinates.length < 2) return null;
  const { GeoJSONSource, Layer } = maplibre;
  return (
    <GeoJSONSource
      id={id}
      data={{
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates },
      }}>
      <Layer
        id={`${id}-line`}
        type="line"
        paint={{
          'line-color': color,
          'line-width': 3,
          ...(dashed ? { 'line-dasharray': [1.5, 1.5] } : {}),
        }}
        layout={{ 'line-cap': 'round', 'line-join': 'round' }}
      />
    </GeoJSONSource>
  );
}

/** Avale le rejet d'une animation caméra interrompue (écran quitté). */
function swallow(result: unknown): void {
  void (result as Promise<unknown> | undefined)?.catch?.(() => {});
}

/** Carte MapLibre avec le tracé du sentier, cadrée sur son emprise. */
export function TrailMap({
  line,
  center,
  zoom = 11,
  onLongPress,
  userFix,
  userCourse,
  highlightPoint,
  children,
}: TrailMapProps) {
  const styleId = useMapStyle((s) => s.styleId);
  const cameraRef = useRef<CameraRef>(null);
  const mapRef = useRef<MapRef>(null);

  // Suivi de position : actif par défaut, coupé au premier déplacement
  // manuel de la carte, réactivé par le bouton recentrer. La ref évite
  // qu'un effet périmé recentre après une coupure.
  const [following, setFollowing] = useState(true);
  const followingRef = useRef(true);
  const setFollow = (value: boolean) => {
    followingRef.current = value;
    setFollowing(value);
  };

  // Orientation de la carte en suivi : direction de marche en haut
  // (course-up, défaut) ou nord en haut. Le cap appliqué est lissé — la
  // caméra ne tourne que si le changement dépasse 8° (anti-tressautement).
  // Doublé ref (lectures dans les effets/handlers) + état (rotation du
  // pointeur pendant le rendu).
  const [courseUp, setCourseUp] = useState(true);
  const appliedBearingRef = useRef(0);
  const applyBearing = (value: number) => {
    appliedBearingRef.current = value;
  };

  // Cap réel de la caméra, lu à chaque changement de région (rotation
  // programmée ou manuelle). C'est lui — et non le dernier cap demandé par le
  // code — qui oriente le pointeur, sinon la flèche pointe mal après une
  // rotation à la main.
  const [cameraBearing, setCameraBearing] = useState(0);

  useEffect(() => {
    if (userFix && followingRef.current) {
      let bearing = appliedBearingRef.current;
      if (courseUp && userCourse != null) {
        if (Math.abs(angleDelta(bearing, userCourse)) > 8) bearing = userCourse;
      } else {
        bearing = 0;
      }
      applyBearing(bearing);
      swallow(
        cameraRef.current?.easeTo({
          center: [userFix.lng, userFix.lat],
          bearing,
          duration: 600,
        }),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userFix?.lat, userFix?.lng, userCourse, courseUp]);

  if (!maplibre) {
    return (
      <ThemedView style={styles.fallback}>
        <ThemedText type="small" style={styles.fallbackText}>
          Carte indisponible dans Expo Go — utilisez un dev build
          (expo run:ios).
        </ThemedText>
      </ThemedView>
    );
  }

  const { Map: MapLibreMap, Camera, GeoJSONSource, Layer } = maplibre;

  const initialViewState =
    line.length >= 2
      ? {
          bounds: flatBounds(line),
          padding: { top: 40, bottom: 40, left: 40, right: 40 },
        }
      : { center: (center ?? [6.8694, 45.9237]) as [number, number], zoom };

  const zoomBy = (delta: number) => {
    void (async () => {
      const current = await mapRef.current?.getZoom();
      if (current != null) {
        swallow(cameraRef.current?.zoomTo(current + delta, { duration: 250 }));
      }
    })();
  };

  const fitTrail =
    line.length >= 2
      ? () => {
          setFollow(false);
          applyBearing(0);
          swallow(
            cameraRef.current?.fitBounds(flatBounds(line), {
              padding: { top: 40, bottom: 40, left: 40, right: 40 },
              bearing: 0,
              duration: 800,
            }),
          );
        }
      : undefined;

  const recenter = userFix
    ? () => {
        setFollow(true);
        const bearing = courseUp && userCourse != null ? userCourse : 0;
        applyBearing(bearing);
        swallow(
          cameraRef.current?.easeTo({
            center: [userFix.lng, userFix.lat],
            bearing,
            duration: 600,
          }),
        );
      }
    : undefined;

  // Bouton disponible dès qu'il y a une position : sans cap (à l'arrêt),
  // le mode course-up s'appliquera dès que la direction sera connue.
  const toggleOrientation = userFix
    ? () => {
        const next = !courseUp;
        setCourseUp(next);
        const bearing = next && userCourse != null ? userCourse : 0;
        applyBearing(bearing);
        swallow(
          cameraRef.current?.easeTo({
            center: [userFix.lng, userFix.lat],
            bearing,
            duration: 600,
          }),
        );
      }
    : undefined;

  // Le pointeur est dessiné dans le repère de la carte : sa rotation est le
  // cap de l'utilisateur MOINS le cap réel de la caméra (≈ 0 en course-up).
  const puckRotation =
    userCourse != null ? Math.round(userCourse - cameraBearing) : null;

  return (
    <View style={styles.wrap}>
      <MapLibreMap
        ref={mapRef}
        style={styles.map}
        mapStyle={MAP_STYLES[styleId].url}
        onRegionDidChange={(e) => {
          // Cap réel de la caméra (inclut les rotations manuelles) : sert à
          // orienter le pointeur de position.
          setCameraBearing(e.nativeEvent.bearing);
          if (e.nativeEvent.userInteraction && followingRef.current) {
            setFollow(false);
          }
        }}
        onLongPress={
          onLongPress
            ? (e) => {
                // LngLat est un tuple [longitude, latitude].
                const [lng, lat] = e.nativeEvent.lngLat;
                onLongPress({ lat, lng });
              }
            : undefined
        }>
        <Camera ref={cameraRef} initialViewState={initialViewState} />
        {line.length >= 2 && (
          <GeoJSONSource
            id="trail"
            data={{
              type: 'Feature',
              properties: {},
              geometry: {
                type: 'LineString',
                coordinates: line.map((p) => [p.lng, p.lat]),
              },
            }}>
            <Layer
              id="trail-casing"
              type="line"
              paint={{ 'line-color': '#ffffff', 'line-width': 7, 'line-opacity': 0.9 }}
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            />
            <Layer
              id="trail-line"
              type="line"
              paint={{ 'line-color': '#D0342C', 'line-width': 4 }}
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            />
          </GeoJSONSource>
        )}
        {highlightPoint && (
          <MapMarker lngLat={[highlightPoint.lng, highlightPoint.lat]}>
            <View style={styles.highlightHalo}>
              <View style={styles.highlightDot} />
            </View>
          </MapMarker>
        )}
        {userFix && (
          <MapMarker lngLat={[userFix.lng, userFix.lat]}>
            <UserPuck rotationDeg={puckRotation} />
          </MapMarker>
        )}
        {children}
      </MapLibreMap>
      <MapStyleToggle />
      <MapControls
        onZoomIn={() => zoomBy(1)}
        onZoomOut={() => zoomBy(-1)}
        onFitTrail={fitTrail}
        onRecenter={recenter}
        following={userFix ? following : false}
        onToggleOrientation={toggleOrientation}
        courseUp={courseUp}
      />
    </View>
  );
}

/** Emprise au format plat [ouest, sud, est, nord] attendu par MapLibre. */
function flatBounds(line: LatLng[]): [number, number, number, number] {
  const [[west, south], [east, north]] = polylineBounds(line);
  return [west, south, east, north];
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
  highlightHalo: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  highlightDot: {
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: '#c0331b',
  },
});
