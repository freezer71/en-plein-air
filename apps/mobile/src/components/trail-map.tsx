import type { CameraRef, MapRef } from '@maplibre/maplibre-react-native';
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { StyleSheet, View } from 'react-native';

import { angleDelta, type LatLng } from '@epa/core';
import { MapControls } from '@/components/map-controls';
import { MapAttribution, MapStyleToggle } from '@/components/map-style-toggle';
import { TerrainLayer } from '@/components/terrain-layer';
import { ZonesLayer } from '@/components/zones-layer';
import { ZonesLegend } from '@/components/zones-legend';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { UserPuck } from '@/components/user-puck';
import { ZoneInfoSheet } from '@/components/zone-info-sheet';
import { Spacing } from '@/constants/theme';
import { polylineBounds } from '@/features/trails/api';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import type { ZoneBounds, ZonesFeatureCollection } from '@/features/zones/api';
import { t } from '@/lib/i18n';
import { mapStyleUrl, useMapStyle } from '@/lib/map-styles';

/** Pitch de la caméra en suivi course-up : la caméra plonge derrière le puck. */
const FOLLOW_PITCH = 55;

/**
 * Position du bouton d'attribution NATIF de MapLibre en mode `externalControls`.
 *
 * CONTRAINTE LICENCE, la plus critique du fichier : le fond par défaut
 * (OpenFreeMap/OSM) ne déclare AUCUNE attribution texte dans `MAP_STYLES` —
 * `MapAttribution` y rend donc `null`, et ce bouton natif est alors la SEULE
 * mention ODbL de la carte. À sa place par défaut (un coin bas, selon la
 * plateforme) il tombe pile sous les boutons ronds que l'écran de guidage pose
 * dans les DEUX coins du bas (`guidance-recenter` bottom 16/right 16 56×56,
 * `guidance-actions` bottom 16/left 16 60×60) : masqué, il ne remplit plus son
 * office.
 *
 * Relevé en haut-DROITE, coin justement libéré par `externalControls` (ni
 * pilule de fond ni colonne `MapControls`), et qui reste libre : la pilule
 * Urgence de l'écran occupe le haut-gauche, ses bandeaux commencent à top 60.
 * Pas en bas-droite à 84 comme la mention texte : les deux s'y superposeraient
 * sur le Plan IGN, qui affiche les deux à la fois.
 * Cote solidaire de `sortie/[slug].tsx` — à revoir si ses surcouches bougent.
 */
const EXTERNAL_ATTRIBUTION_POSITION = { top: 8, right: 8 } as const;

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
   * Joue la séquence d'intro cinématique (plan large du tracé puis plongée
   * vers la position) au premier fix GPS en suivi. Défaut : true dès qu'une
   * position est fournie.
   */
  cinematicIntro?: boolean;
  /**
   * Point à mettre en surbrillance au-dessus du tracé (pastille rouge balisage,
   * halo blanc) — ex. scrub du profil altimétrique de la fiche.
   */
  highlightPoint?: { lat: number; lng: number } | null;
  /**
   * Décale les surcouches (pilule de fond, contrôles) sous un header de
   * navigation transparent qui recouvrirait sinon le haut de la carte
   * (fiche sentier en parallaxe). Défaut : 0.
   */
  overlayTopInset?: number;
  /**
   * HUD de marche épuré (guidage) : masque les bascules relief/zones et la
   * légende des zones. Les COUCHES, elles, restent allumées — leur état vit
   * dans le store partagé `useMapStyle` et `TerrainLayer`/`ZonesLayer` sont
   * montés indépendamment de ces contrôles ; seuls leurs réglages et la légende
   * quittent cet écran, et restent accessibles depuis l'Explorer et la fiche.
   * Défaut : false.
   */
  minimalControls?: boolean;
  /**
   * Bouton « recadrer sur le tracé » (défaut : affiché). La fiche le masque :
   * sa carte s'ouvre déjà cadrée sur le tracé, et son bandeau de 400 pt ne peut
   * pas accueillir un objet de plus dans la colonne — voir le budget de hauteur
   * documenté sur `overlayTopInset` dans app/sentier/[slug].tsx.
   */
  showFitTrail?: boolean;
  /**
   * FeatureCollection des zones bivouac déjà chargée par l'écran (guidage, qui
   * les exploite aussi hors carte) : transmise à `ZonesLayer` pour éviter un
   * second GET de la même emprise. Omise : la couche fetche elle-même.
   */
  zonesData?: ZonesFeatureCollection | null;
  /**
   * Contrôles pilotés par l'écran (guidage v2) : masque la colonne
   * `MapControls` ET la pilule de fond ; seule l'attribution reste (contrainte
   * de licence — jamais masquée). L'écran pilote alors la caméra via
   * `TrailMapHandle`. Défaut : false.
   */
  externalControls?: boolean;
  /** Notifie l'écran du suivi caméra (bouton recentrer externalisé). */
  onFollowingChange?: (following: boolean) => void;
  /** Notifie l'écran du mode d'orientation (libellé de l'action). */
  onCourseUpChange?: (courseUp: boolean) => void;
  children?: ReactNode;
}

/**
 * Poignée impérative de `TrailMap` (précédent : `GuidanceWeatherSheetHandle`
 * dans `guidance-weather-sheet.tsx`) : permet à un écran en `externalControls`
 * de piloter la caméra depuis ses propres boutons, sans dupliquer la logique
 * de recentrage/recadrage/orientation/zoom qui vit ici. Chaque méthode est un
 * no-op silencieux si la précondition n'est pas remplie (pas de fix GPS, tracé
 * trop court…) — même garde que les fermetures internes qu'elle expose.
 */
export interface TrailMapHandle {
  /** Recentre la caméra sur la position et réactive le suivi. */
  recenter: () => void;
  /** Recadre la caméra sur l'emprise du tracé. */
  fitTrail: () => void;
  /** Bascule course-up / nord en haut. */
  toggleOrientation: () => void;
  /** Zoom relatif (delta positif = avant, négatif = arrière). */
  zoomBy: (delta: number) => void;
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
export const TrailMap = forwardRef<TrailMapHandle, TrailMapProps>(function TrailMap(
  {
    line,
    center,
    zoom = 11,
    onLongPress,
    userFix,
    userCourse,
    cinematicIntro = true,
    highlightPoint,
    overlayTopInset = 0,
    minimalControls = false,
    showFitTrail = true,
    zonesData,
    externalControls = false,
    onFollowingChange,
    onCourseUpChange,
    children,
  },
  ref,
) {
  const styleId = useMapStyle((s) => s.styleId);
  const scheme = useColorScheme();
  const dark = scheme === 'dark';
  const theme = useTheme();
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
    onFollowingChange?.(value);
  };

  // Orientation de la carte en suivi : direction de marche en haut
  // (course-up, défaut) ou nord en haut. Le cap appliqué est lissé — la
  // caméra ne tourne que si le changement dépasse 8° (anti-tressautement).
  // Doublé ref (lectures dans les effets/handlers) + état (rotation du
  // pointeur pendant le rendu).
  const [courseUp, setCourseUpState] = useState(true);
  const setCourseUp = (value: boolean) => {
    setCourseUpState(value);
    onCourseUpChange?.(value);
  };
  const appliedBearingRef = useRef(0);
  const applyBearing = (value: number) => {
    appliedBearingRef.current = value;
  };

  // Dernier easeTo de suivi réellement appliqué — évite de relancer une
  // animation caméra à chaque évènement boussole quand rien n'a changé.
  const lastEaseRef = useRef<{ lat: number; lng: number; bearing: number } | null>(null);

  // Cap réel de la caméra, lu à chaque changement de région (rotation
  // programmée ou manuelle). C'est lui — et non le dernier cap demandé par le
  // code — qui oriente le pointeur, sinon la flèche pointe mal après une
  // rotation à la main.
  const [cameraBearing, setCameraBearing] = useState(0);

  // Emprise servie à la couche zones : celle du tracé (fiche/guidage), sinon
  // un carré autour du centre — la caméra ne s'éloigne guère du sentier ici.
  const zoneBounds = useMemo<ZoneBounds>(() => {
    if (line.length >= 2) {
      const [west, south, east, north] = flatBounds(line);
      return { west, south, east, north };
    }
    const [lng, lat] = center ?? [6.8694, 45.9237];
    return { west: lng - 0.1, south: lat - 0.1, east: lng + 0.1, north: lat + 0.1 };
  }, [line, center]);

  // Séquence d'intro cinématique : jouée une seule fois, au premier fix GPS
  // reçu en suivi. `introRunningRef` empêche le suivi normal de court-circuiter
  // la plongée. Les timers vivent en ref pour survivre aux re-rendus (les fixes
  // GPS arrivent ~1/s) et ne sont annulés qu'au démontage.
  const introPlayedRef = useRef(false);
  const introRunningRef = useRef(false);
  const introTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(
    () => () => {
      introTimers.current.forEach(clearTimeout);
    },
    [],
  );

  useEffect(() => {
    if (!userFix || !followingRef.current) return;

    // Premier fix en suivi avec un tracé cadrable → plan large puis plongée.
    if (cinematicIntro && !introPlayedRef.current && line.length >= 2) {
      introPlayedRef.current = true;
      introRunningRef.current = true;
      const fix = userFix;
      // 1) Plan large du tracé, nord en haut, à plat (~1 s).
      applyBearing(0);
      swallow(
        cameraRef.current?.fitBounds(flatBounds(line), {
          padding: { top: 60, bottom: 60, left: 60, right: 60 },
          bearing: 0,
          pitch: 0,
          duration: 1000,
        }),
      );
      // 2) Plongée vers la position (zoom serré + pitch) une fois le plan posé.
      introTimers.current.push(
        setTimeout(() => {
          if (!followingRef.current) {
            introRunningRef.current = false;
            return;
          }
          const bearing = courseUp && userCourse != null ? userCourse : 0;
          applyBearing(bearing);
          swallow(
            cameraRef.current?.easeTo({
              center: [fix.lng, fix.lat],
              zoom: 16,
              bearing,
              pitch: courseUp ? FOLLOW_PITCH : 0,
              duration: 1200,
            }),
          );
          introTimers.current.push(
            setTimeout(() => {
              introRunningRef.current = false;
            }, 1300),
          );
        }, 1050),
      );
      return;
    }

    // Ne pas interrompre la plongée d'intro en cours.
    if (introRunningRef.current) return;

    // Suivi normal : recentrage lissé, pitch selon le mode d'orientation.
    let bearing = appliedBearingRef.current;
    if (courseUp && userCourse != null) {
      if (Math.abs(angleDelta(bearing, userCourse)) > 8) bearing = userCourse;
    } else {
      bearing = 0;
    }
    const last = lastEaseRef.current;
    const moved = !last || last.lat !== userFix.lat || last.lng !== userFix.lng;
    const turned = !last || last.bearing !== bearing;
    if (!moved && !turned) return; // évènement boussole < 8° sur fix inchangé : rien à animer
    lastEaseRef.current = { lat: userFix.lat, lng: userFix.lng, bearing };
    applyBearing(bearing);
    swallow(
      cameraRef.current?.easeTo({
        center: [userFix.lng, userFix.lat],
        bearing,
        pitch: courseUp ? FOLLOW_PITCH : 0,
        duration: 600,
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userFix?.lat, userFix?.lng, userCourse, courseUp]);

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
              // Vue d'ensemble à plat : on remet la caméra au ras du sol.
              pitch: 0,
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
            pitch: courseUp ? FOLLOW_PITCH : 0,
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
            // Course-up → plongée ; nord en haut → à plat.
            pitch: next ? FOLLOW_PITCH : 0,
            duration: 600,
          }),
        );
      }
    : undefined;

  // Poignée impérative (guidage v2, tâche 5) : expose les fermetures
  // ci-dessus telles quelles, avec leurs garde-fous existants (no-op si pas
  // de fix GPS ou tracé trop court pour `fitTrail`/`recenter`/`toggleOrientation`).
  // Placée AVANT le repli Expo Go ci-dessous : un hook ne peut pas suivre un
  // retour conditionnel (règle des hooks).
  useImperativeHandle(ref, () => ({
    recenter: () => recenter?.(),
    fitTrail: () => fitTrail?.(),
    toggleOrientation: () => toggleOrientation?.(),
    zoomBy,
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

  const { Map: MapLibreMap, Camera, GeoJSONSource, Layer } = maplibre;

  const initialViewState =
    line.length >= 2
      ? {
          bounds: flatBounds(line),
          padding: { top: 40, bottom: 40, left: 40, right: 40 },
        }
      : { center: (center ?? [6.8694, 45.9237]) as [number, number], zoom };

  // Le pointeur est dessiné dans le repère de l'écran. En suivi course-up, la
  // caméra converge vers le cap : le pointeur est ÉPINGLÉ vers le haut plutôt
  // que recalculé contre le cap réel de la caméra — sinon chaque événement
  // boussole (pas de 3°) le fait pivoter instantanément puis « revenir »
  // pendant les 600 ms d'animation caméra, et sous le seuil des 8° il
  // tremblerait sans que la carte bouge. C'est la carte qui tourne, pas la
  // flèche. Hors suivi (carte déplacée) ou nord en haut, rotation libre :
  // cap de l'utilisateur MOINS cap réel de la caméra (rotations manuelles
  // incluses).
  const puckRotation =
    userCourse == null
      ? null
      : following && courseUp
        ? 0
        : Math.round(userCourse - cameraBearing);

  return (
    <View style={styles.wrap}>
      <MapLibreMap
        ref={mapRef}
        style={styles.map}
        mapStyle={mapStyleUrl(styleId, dark)}
        // Wordmark MapLibre masqué : le wrapper est sous licence MIT, qui
        // n'exige que la mention du copyright dans les copies du logiciel, pas
        // un logo dans l'interface. L'attribution des DONNÉES, elle, reste
        // obligatoire (ODbL pour OSM, Licence Ouverte pour l'IGN) : le bouton
        // d'attribution natif est conservé, et la mention IGN est affichée par
        // MapStyleToggle quand le Plan IGN est actif.
        // À ne jamais passer à false : sur le fond par défaut (OpenFreeMap),
        // `MAP_STYLES` ne déclare pas d'attribution texte, donc ce bouton est
        // la SEULE mention ODbL affichée. Il doit aussi rester dégagé — un
        // bouton recouvert vaut un bouton absent (cf. `attributionPosition`).
        logo={false}
        // Guidage : le bouton d'attribution natif est déplacé hors des deux
        // coins du bas, que l'écran occupe avec ses boutons ronds — voir
        // EXTERNAL_ATTRIBUTION_POSITION. Prop posée par spread et non à
        // `undefined` : `exactOptionalPropertyTypes` refuse la seconde forme,
        // et les autres écrans doivent garder la position native par défaut.
        {...(externalControls
          ? { attributionPosition: EXTERNAL_ATTRIBUTION_POSITION }
          : {})}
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
        {/* Relief ombré + tamis sombre, montés en premier → sous le tracé. */}
        <TerrainLayer />
        {/* Zones réglementées bivouac : au-dessus du relief, sous le tracé.
            `data` non fournie (undefined) → la couche fetche elle-même. */}
        <ZonesLayer bounds={zoneBounds} data={zonesData} />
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
            {/* fixe : tracé du sentier (rendu carto) — halo blanc + rouge
                balisage, lisibles sur fond clair comme sombre, hors thème. */}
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
            <View style={styles.highlightHalo} pointerEvents="none">
              <View style={[styles.highlightDot, { backgroundColor: theme.blaze }]} />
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
      {/* Surcouches décalées sous un éventuel header transparent. */}
      <View style={[StyleSheet.absoluteFill, { top: overlayTopInset }]} pointerEvents="box-none">
        {externalControls ? (
          // Contrôles pilotés par l'écran (guidage v2) : ni pilule de fond ni
          // colonne de contrôles, mais l'attribution reste — CONTRAINTE
          // LICENCE, elle ne doit jamais disparaître d'une carte affichée.
          // Relevée au-dessus des boutons ronds que l'écran pose dans les deux
          // coins du bas : à sa cote par défaut (bottom 44), le bouton
          // Recentrer du guidage (bottom 16, 56 de haut → sommet à 72) la
          // recouvrait. Rendue « masquée » vaut « absente » côté licence.
          <MapAttribution style={styles.attributionAboveControls} />
        ) : (
          <>
            <MapStyleToggle />
            {!minimalControls && <ZonesLegend />}
            <MapControls
              onZoomIn={() => zoomBy(1)}
              onZoomOut={() => zoomBy(-1)}
              onFitTrail={showFitTrail ? fitTrail : undefined}
              onRecenter={recenter}
              following={userFix ? following : false}
              onToggleOrientation={toggleOrientation}
              courseUp={courseUp}
              showLayerToggles={!minimalControls}
            />
          </>
        )}
      </View>
      {/* Feuille des zones réglementées (appui sur un polygone), montée en
          frère de la surcouche : elle se pose en bas d'écran, sans hériter du
          décalage `overlayTopInset` réservé aux contrôles de carte. */}
      <ZoneInfoSheet />
    </View>
  );
});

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
  /*
   * Attribution relevée au-dessus des boutons ronds de l'écran hôte, en mode
   * `externalControls`. Cote SOLIDAIRE de `sortie/[slug].tsx` — à revoir avec
   * elle si les boutons bougent :
   *   84 = bouton Actions (bottom 16, 60 de haut → sommet à 76) + le gap
   *        habituel de 8. Le bouton Recentrer (bottom 16, 56 → sommet à 72)
   *        passe a fortiori dessous.
   * Décalage VERTICAL et non horizontal (`right: 80` aurait suffi aujourd'hui) :
   * la mention garde alors toute la largeur, donc aucune chance de recoller au
   * bouton si le texte d'attribution s'allonge ou grossit en Dynamic Type.
   */
  attributionAboveControls: {
    bottom: 84,
  },
  // Surbrillance d'un point au-dessus du tracé : pastille rouge balisage
  // dans un halo blanc (contrat consommé par la piste Fiche).
  highlightHalo: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff', // fixe : halo blanc du point de surbrillance (marqueur carto)
    shadowColor: '#000000', // fixe : ombre portée, noire quel que soit le thème
    shadowOpacity: 0.3,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  highlightDot: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
  },
});
