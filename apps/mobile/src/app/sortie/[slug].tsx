import * as Location from 'expo-location';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  TrackMatcher,
  boundsContainPoint,
  buildElevationSegments,
  elapsedMs,
  elevationAtM,
  formatDistanceIn,
  haversineDistance,
  headingRelativeBearing,
  initialEtaState,
  isPaused,
  markerDistanceBearing,
  multiPolygonBounds,
  nextSlopeAt,
  pauseTimer,
  pointInMultiPolygon,
  resumeTimer,
  segmentStats,
  startTimer,
  updateEta,
  type DistanceUnit,
  type GuidanceState,
  type LatLng,
  type OutingMarker,
  type OutingTimer,
  type UpcomingSlope,
} from '@epa/core';
import { GuidanceActionsMenu } from '@/components/guidance-actions-menu';
import { GuidanceDetailsDrawer } from '@/components/guidance-details-drawer';
import {
  GuidanceReturnBanner,
  markerIcon,
  type ReturnTarget,
} from '@/components/guidance-return-banner';
import { GuidanceStatusBlock } from '@/components/guidance-status-block';
import {
  GuidanceWeatherSheet,
  type GuidanceWeatherSheetHandle,
} from '@/components/guidance-weather-sheet';
import {
  CampIcon,
  GridIcon,
  PinIcon,
  TargetIcon,
  TentIcon,
  WarningIcon,
  WaterIcon,
} from '@/components/icons';
import { EmergencyCard } from '@/components/emergency-card';
import { OfftrackBanner } from '@/components/offtrack-banner';
import { ScreenCurtain } from '@/components/screen-curtain';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { PressableScale } from '@/components/ui/pressable-scale';
import { ThemedView } from '@/components/themed-view';
import { MapLine, MapMarker, TrailMap, type TrailMapHandle } from '@/components/trail-map';
import { ZONE_COLORS } from '@/components/zones-layer';
import { INK_SOLID, ON_INK, Radii, Spacing } from '@/constants/theme';
import {
  clearActiveOuting,
  loadActiveOuting,
  saveActiveOuting,
  snapshotOutingRecap,
} from '@/features/outing/active-outing';
import { daylightLeft } from '@/features/outing/daylight';
import {
  polylineBounds,
  toPolyline,
  useBivouacSpots,
  useTrail,
  useTrailPois,
  useWeather,
} from '@/features/trails/api';
import { useZonesBivouac, type ZoneFeatureProperties } from '@/features/zones/api';
import { useZoneSelection } from '@/features/zones/selection';
import { useMapStyle } from '@/lib/map-styles';
import { useCompassHeading } from '@/hooks/use-compass-heading';
import { requestLocationPermission } from '@/hooks/use-location-permission';
import { useTheme } from '@/hooks/use-theme';
import { useDistanceUnit } from '@/lib/distance-unit';
import { haptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { showToast } from '@/lib/toast';

const SNAP_SPRING = { damping: 24, stiffness: 260, mass: 0.7 } as const;

/**
 * Pas de ré-échantillonnage de la position servant au croisement avec les zones
 * réglementaires, en mètres. Le test point-dans-polygone parcourt des milliers
 * de sommets INPN : le refaire à chaque fix (~1/s) ne change jamais la réponse,
 * deux fix consécutifs tombant dans la même zone.
 */
const ZONE_REFRESH_DISTANCE_M = 20;

/**
 * Pas de ré-échantillonnage de l'abscisse servant à l'ETA, en mètres. Même
 * raison que ci-dessus : le barème DIN parcourt tout le profil, deux fix
 * immobiles doivent produire la même entrée pour que l'effet ne se relance pas.
 */
const ETA_REFRESH_DISTANCE_M = 10;

/** Cadence de rafraîchissement de l'ETA à l'arrêt (le temps actif, lui, court). */
const ETA_TICK_MS = 60_000;

/**
 * Précision GPS (m) au-delà de laquelle on prévient le randonneur : sous
 * couvert forestier ou en fond de vallée le fix flotte, et la distance
 * restante affichée mérite alors d'être relativisée.
 */
const GPS_WEAK_ACCURACY_M = 30;

/** Quantum de rotation des flèches (°) : sous ce pas, la boussole ne re-rend rien. */
const BEARING_STEP_DEG = 5;

/** Du plus restrictif au moins restrictif : c'est l'interdiction qui prime. */
function zoneSeverity(statut: ZoneFeatureProperties['statut']): number {
  return statut === 'interdit' ? 0 : statut === 'reglemente' ? 1 : 2;
}

/**
 * Ligne « pente à venir » du panneau. Deux formulations : le randonneur est
 * DANS le segment (« Montée · 1,2 km · … ») ou il l'a encore devant lui
 * (« Montée dans 400 m · … ») — sans quoi une montée annoncée à 2 km de là se
 * lisait comme une montée déjà commencée.
 */
function slopeLine(upcoming: UpcomingSlope, unit: DistanceUnit): string {
  const distance = formatDistanceIn(unit, upcoming.aheadDistanceM);
  const level = t(`outing.slopeLevels.${upcoming.level}`);
  const starts = formatDistanceIn(unit, upcoming.startsInM);
  const elevation = Math.round(upcoming.aheadElevationM);
  if (upcoming.kind === 'montee') {
    return upcoming.inSegment
      ? t('outing.nextClimb', { distance, dplus: elevation, level })
      : t('outing.nextClimbIn', { starts, distance, dplus: elevation, level });
  }
  return upcoming.inSegment
    ? t('outing.nextDescent', { distance, dminus: elevation, level })
    : t('outing.nextDescentIn', { starts, distance, dminus: elevation, level });
}

/**
 * Écran de guidage (premier plan) : position GPS en continu → TrackMatcher →
 * distance restante, heure d'arrivée estimée et alerte hors-sentier. Écran
 * maintenu allumé pendant la sortie ; carte nue en marche (quatre zones
 * permanentes seulement : carte, bloc statut, tiroir Détails, bouton Actions),
 * tout le reste replié derrière le menu d'actions ou le tiroir.
 */
export default function OutingScreen() {
  const theme = useTheme();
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
  // Précision GPS quantifiée au pas de 10 m (et seulement quand elle est
  // mauvaise) : le suffixe « GPS ±40 m » du bloc statut ne doit pas changer à
  // chaque fix, sinon il clignote.
  const [gpsAccuracyM, setGpsAccuracyM] = useState<number | null>(null);
  // Panneau urgences (numéros + position), ouvert par la pilule sur la carte.
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  // Rideau d'économie d'écran : voile noir plein écran, le guidage continue
  // derrière. Toujours retombé au réveil (jamais persisté).
  const [curtainOn, setCurtainOn] = useState(false);
  // Menu d'actions (bouton rond bas-gauche) : tout ce qui n'est pas permanent.
  const [actionsOpen, setActionsOpen] = useState(false);
  // Tiroir « Détails » du panneau : parcouru, écart, chrono, profil, unité,
  // Pause/Terminer. Replié par défaut — en marche, un chiffre suffit.
  const [detailsOpen, setDetailsOpen] = useState(false);
  // Zones réglementaires du secteur : sert à dire au randonneur qu'il se
  // trouve DANS une zone où le bivouac est interdit ou encadré. Le croisement
  // est local (polygones déjà en cache) — l'info reste donc disponible sans
  // réseau, là où elle compte le plus.
  const zonesEnabled = useMapStyle((s) => s.zonesEnabled);
  const openZoneInfo = useZoneSelection((s) => s.open);
  const zoneBounds = useMemo(() => {
    if (line.length < 2) return null;
    const [[west, south], [east, north]] = polylineBounds(line);
    return { west, south, east, north };
  }, [line]);
  const { data: zonesData } = useZonesBivouac(zoneBounds, zonesEnabled);
  const [guidance, setGuidance] = useState<GuidanceState | null>(null);
  const subscription = useRef<Location.LocationSubscription | null>(null);
  // Dernier fix reçu : re-soumis périodiquement à l'arrêt (voir plus bas).
  const lastFixRef = useRef<{ point: LatLng; accuracy: number; timestamp: number } | null>(
    null,
  );

  // Caméra pilotée depuis l'écran (`externalControls`) : la carte n'affiche
  // plus ses propres contrôles, ce sont le bouton Recentrer et le menu
  // d'actions qui appellent la poignée.
  const mapRef = useRef<TrailMapHandle>(null);
  // Doublons locaux des états internes de TrailMap, poussés par ses callbacks —
  // valeurs initiales alignées sur ses défauts (suivi engagé, course-up).
  const [following, setFollowing] = useState(true);
  const [courseUp, setCourseUp] = useState(true);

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

  const paused = isPaused(timer);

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

  // Rappel de responsabilité au début du guidage : un toast éphémère au
  // montage plutôt qu'un bloc dans le panneau. Il se dit une fois, s'efface
  // seul, et ne prend aucune place permanente à l'écran — le panneau du bas
  // est réservé à ce qui sert en marche.
  useEffect(() => {
    showToast(t('safety.disclaimerShort'));
  }, []);

  // Pré-index des zones : une emprise rectangulaire par zone, calculée une fois
  // par jeu de données. Elle sert de pré-filtre bon marché — quatre
  // comparaisons — devant le test point-dans-polygone sur les anneaux exacts.
  const zonesIndex = useMemo(
    () =>
      zonesData?.features.map((f) => ({
        feature: f,
        bounds: multiPolygonBounds(f.geometry.coordinates),
      })) ?? null,
    [zonesData],
  );
  // Position ré-échantillonnée au pas de 20 m pour le croisement. Le setState
  // renvoyant la référence précédente tant qu'on n'a pas bougé d'autant, React
  // abandonne le rendu : aucun re-rendu entre deux pas.
  const [zoneFix, setZoneFix] = useState<LatLng | null>(null);
  useEffect(() => {
    if (!fix) return;
    // Pas de cascade de rendus malgré le setState en effet : le réducteur rend
    // `prev` à l'identique en dessous du seuil, et React abandonne alors le
    // rendu — c'est justement le but du ré-échantillonnage.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setZoneFix((prev) =>
      prev && haversineDistance(prev, fix) < ZONE_REFRESH_DISTANCE_M ? prev : fix,
    );
  }, [fix]);

  // Zones contenant la position courante, la plus restrictive en tête. Le
  // point est testé contre les polygones exacts : longer une limite ne doit
  // pas déclencher l'annonce, seul le fait d'être vraiment dedans compte.
  //
  // Latence d'entrée en zone ≤ 20 m, assumée : l'information compte au moment
  // de planter la tente, pas au mètre près en marchant. En échange, le
  // ray-casting sur les milliers de sommets INPN ne tourne plus qu'aux pas de
  // 20 m, et seulement pour les zones dont l'emprise contient déjà le point.
  const currentZones = useMemo<ZoneFeatureProperties[]>(() => {
    if (!zoneFix || !zonesIndex) return [];
    return zonesIndex
      .filter(
        ({ feature, bounds }) =>
          bounds != null &&
          boundsContainPoint(bounds, zoneFix) &&
          pointInMultiPolygon(zoneFix, feature.geometry.coordinates),
      )
      .map(({ feature }) => feature.properties)
      .sort((a, b) => zoneSeverity(a.statut) - zoneSeverity(b.statut));
  }, [zoneFix, zonesIndex]);
  const currentZone = currentZones[0];
  const togglePause = () => {
    const next = paused ? resumeTimer(timer, Date.now()) : pauseTimer(timer, Date.now());
    setTimer(next);
    saveActiveOuting({ slug, timer: next, markers });
  };

  // Garder l'écran allumé pendant la sortie : actif tant que le chrono tourne,
  // relâché à la pause et à la sortie de l'écran (économie de batterie).
  useEffect(() => {
    if (paused) {
      deactivateKeepAwake().catch(() => {});
      return;
    }
    activateKeepAwakeAsync().catch(() => {});
    return () => {
      deactivateKeepAwake().catch(() => {});
    };
  }, [paused]);

  // Pose de marqueur et mode « retour au point » (balade autour du camp).
  const [markSheetOpen, setMarkSheetOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [returnTarget, setReturnTarget] = useState<ReturnTarget | null>(null);

  const persistMarkers = (next: OutingMarker[]) => {
    setMarkers(next);
    saveActiveOuting({ slug, timer, markers: next });
  };

  const addMarker = (kind: OutingMarker['kind'], name: string) => {
    if (!fix) return;
    persistMarkers([...markers, newOutingMarker(kind, name, fix)]);
    closeMarkerSheet();
  };

  const removeMarker = (id: string) => {
    persistMarkers(markers.filter((m) => m.id !== id));
    setReturnTarget((target) => (target?.id === id ? null : target));
  };

  /** Suppression d'un marqueur perso : appui long sur sa pastille, confirmé. */
  const confirmRemoveMarker = (marker: OutingMarker) => {
    Alert.alert(t('outing.deleteMarkerTitle'), marker.name, [
      { text: t('outing.markerCancel'), style: 'cancel' },
      {
        text: t('outing.deleteMarkerConfirm'),
        style: 'destructive',
        onPress: () => removeMarker(marker.id),
      },
    ]);
  };

  // Sheet de pose de marqueur : swipe vers le bas pour fermer (poignée).
  const markerTy = useSharedValue(0);
  const openMarkerSheet = () => setMarkSheetOpen(true);
  const closeMarkerSheet = () => {
    markerTy.value = 0;
    setMarkSheetOpen(false);
    setCustomName('');
  };
  const markerPan = Gesture.Pan()
    .activeOffsetY(10)
    .failOffsetY(-10)
    .onUpdate((e) => {
      markerTy.value = Math.max(0, e.translationY);
    })
    .onEnd((e) => {
      if (e.translationY > 80 || e.velocityY > 600) {
        runOnJS(closeMarkerSheet)();
      } else {
        markerTy.value = withSpring(0, SNAP_SPRING);
      }
    });
  const markerSheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: markerTy.value }],
  }));

  // Orientation : boussole (direction du téléphone) en priorité, sinon cap
  // GPS (direction de déplacement — seul disponible au simulateur), sinon
  // repli « relatif au nord ». Sert aux flèches ET au pointeur de position.
  const heading = useCompassHeading();
  const [course, setCourse] = useState<number | null>(null);
  const orientation = heading ?? course;

  // Panneau « Météo & bivouac » : météo au point du randonneur, arrondie
  // (~1 km et 50 m d'altitude) pour ne pas re-fetcher à chaque fix GPS.
  const weatherSheetRef = useRef<GuidanceWeatherSheetHandle>(null);
  // Deux espaces métriques cohabitent volontairement, ne pas les confondre :
  //  - `guidance.alongDistance` — espace MATCHER (somme des haversines du tracé
  //    OSM) : c'est lui qui sert au « Parcouru » affiché et au curseur du
  //    profil, les deux devant coller à la géométrie réellement suivie ;
  //  - `trail.lengthM − remainingDistance` (ci-dessous) — espace LONGUEUR
  //    OFFICIELLE du sentier, conservé tel quel pour la feuille météo et le
  //    récap de fin, qui parlent la même langue que la fiche du sentier.
  // Les deux divergent de 1 à 2 % : chacun garde ses consommateurs.
  const traveledM =
    trail && guidance ? Math.max(0, trail.lengthM - guidance.remainingDistance) : null;
  // Distance parcourue arrondie au palier de 25 m pour la SEULE feuille météo :
  // ses props restent alors identiques d'un fix à l'autre, et son `memo` la
  // dispense de tout re-rendu (hooks compris) tant qu'elle est fermée. Le récap
  // de fin et le profil d'altitude gardent la valeur exacte.
  const sheetTraveledM = traveledM != null ? Math.round(traveledM / 25) * 25 : null;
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

  // Relief : segments montée/descente du profil et pente annoncée devant le
  // randonneur. Les segments ne dépendent que du sentier — calculés une seule
  // fois, jamais à chaque fix GPS.
  const hasProfile = profile != null && profile.length >= 2;
  const profileTotalM = hasProfile ? profile[profile.length - 1]![0] : 0;
  const segments = useMemo(
    () => (profile != null && profile.length >= 2 ? buildElevationSegments(profile) : []),
    [profile],
  );
  // Abscisse en ESPACE PROFIL : `alongDistance` (espace matcher) remise à
  // l'échelle du profil, dont la longueur totale diffère de 1 à 2 %. Quantifiée
  // au pas de 10 m pour que deux fix immobiles produisent la même valeur — le
  // profil et sa ligne de pente ne se re-rendent alors pas pour rien.
  const alongProfileM =
    guidance && hasProfile && matcher && matcher.totalDistance > 0
      ? Math.round(
          ((guidance.alongDistance / matcher.totalDistance) * profileTotalM) /
            ETA_REFRESH_DISTANCE_M,
        ) * ETA_REFRESH_DISTANCE_M
      : null;
  const upcoming = useMemo(
    () =>
      profile != null && segments.length > 0 && alongProfileM != null
        ? nextSlopeAt(profile, segments, alongProfileM)
        : null,
    [profile, segments, alongProfileM],
  );
  // Unité d'affichage des distances (km/m) : choix explicite dans le tiroir
  // Détails, plus de bascule aveugle au tap sur un chiffre.
  const unit = useDistanceUnit((s) => s.unit);
  const setUnit = useDistanceUnit((s) => s.setUnit);
  // Récap de la carte profil : distance et D+/D− déjà traversés, et leur
  // symétrique à venir. Mémoïsé sur l'abscisse quantifiée (10 m) — recalcul
  // O(profil) tous les 10 m de progression, jamais à chaque fix.
  const traverse = useMemo(
    () =>
      profile != null && alongProfileM != null
        ? {
            passe: segmentStats(profile, 0, alongProfileM),
            avenir: segmentStats(profile, alongProfileM, profileTotalM),
          }
        : null,
    [profile, alongProfileM, profileTotalM],
  );

  // Position en continu → matcher → état de guidage.
  //
  // À la pause, on DÉGRADE l'abonnement (précision Balanced, cadence plus
  // lâche) au lieu de le couper : la carte garde une position fraîche, pour un
  // coût GPS minimal. SAUF si la feuille Urgences est ouverte — elle partage
  // des coordonnées aux secours, une position d'urgence doit donc rester en
  // pleine précision, pause ou pas. En marche, `High` suffit —
  // `BestForNavigation` est pensé pour la navigation véhicule branchée sur
  // secteur et vide la batterie en rando. Rappel : sur iOS seul
  // `distanceInterval` (distanceFilter) est pris en compte, `timeInterval` ne
  // joue que sur Android.
  useEffect(() => {
    if (!matcher) return;
    let cancelled = false;

    (async () => {
      const granted = await requestLocationPermission();
      if (cancelled) return;
      if (!granted) {
        setPermissionDenied(true);
        return;
      }
      try {
        const sub = await Location.watchPositionAsync(
          paused && !emergencyOpen
            ? {
                accuracy: Location.Accuracy.Balanced,
                timeInterval: 5000,
                distanceInterval: 5,
              }
            : {
                accuracy: Location.Accuracy.High,
                timeInterval: 2000,
                distanceInterval: 3,
              },
          (loc) => {
            const point = {
              lat: loc.coords.latitude,
              lng: loc.coords.longitude,
            };
            setFix(point);
            const accuracy = loc.coords.accuracy ?? 30;
            lastFixRef.current = { point, accuracy, timestamp: loc.timestamp };
            // Précision annoncée seulement quand elle est mauvaise, et
            // quantifiée au pas de 10 m : le réducteur rend `prev` à
            // l'identique le reste du temps, React abandonne alors le rendu.
            const rounded =
              accuracy > GPS_WEAK_ACCURACY_M ? Math.round(accuracy / 10) * 10 : null;
            setGpsAccuracyM((prev) => (prev === rounded ? prev : rounded));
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
                accuracy,
              }),
            );
          },
        );
        // Le cleanup a pu passer pendant l'await (démontage, ou simple bascule
        // de `paused` / `emergencyOpen` qui re-déclenche l'effet) : on jette
        // l'abonnement orphelin plutôt que de le publier dans la ref, sinon il
        // fuite.
        if (cancelled) {
          sub.remove();
          return;
        }
        subscription.current = sub;
      } catch {
        // Localisation indisponible au niveau système (services coupés en
        // cours de sortie) : même issue de secours que la permission refusée,
        // le panneau propose d'ouvrir les réglages.
        if (!cancelled) setPermissionDenied(true);
      }
    })();

    return () => {
      cancelled = true;
      subscription.current?.remove();
      subscription.current = null;
    };
  }, [matcher, paused, emergencyOpen]);

  // À l'arrêt, le filtre de distance du watcher ci-dessus retient les fix : sans
  // updates répétés, l'hystérésis temporelle du TrackMatcher ne confirme
  // jamais un écart. On re-soumet le dernier fix toutes les 5 s tant qu'aucun
  // fix frais n'arrive, pour que l'alerte hors-sentier se déclenche même
  // immobile. Coupé à la pause et à l'unmount.
  useEffect(() => {
    if (!matcher || paused) return;
    const id = setInterval(() => {
      const last = lastFixRef.current;
      if (!last) return;
      if (Date.now() - last.timestamp <= 5000) return;
      setGuidance(
        matcher.update({ ...last.point, timestamp: Date.now(), accuracy: last.accuracy }),
      );
    }, 5000);
    return () => clearInterval(id);
  }, [matcher, paused]);

  // Heure d'arrivée estimée (barème DIN × facteur personnel appris en marche).
  //
  // L'estimateur est PUR : son état lissé vit en ref et l'effet ne pousse dans
  // l'état React que le résultat, avec bail (même pattern que `zoneFix`).
  // Deux et seulement deux choses le relancent : avancer d'un pas de 10 m
  // (`etaAlongM`) et le tic de 60 s (`etaTick`, qui fait vieillir le temps
  // actif même à l'arrêt). Jamais à chaque fix GPS : le barème DIN parcourt
  // tout le profil à chaque appel.
  //
  // L'HEURE d'arrivée est figée ICI, à l'instant de l'estimation, et pas
  // recalculée au rendu : `Date.now()` pendant le rendu est impur (le composant
  // rend ~1/s au rythme des fix, l'heure affichée dériverait d'un rendu à
  // l'autre sans qu'aucune estimation n'ait été refaite).
  const etaStateRef = useRef(initialEtaState());
  const [eta, setEta] = useState<{ remainingMin: number; arrivalMs: number } | null>(null);
  const [etaTick, setEtaTick] = useState(0);
  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => setEtaTick((v) => v + 1), ETA_TICK_MS);
    return () => clearInterval(id);
  }, [paused]);

  // Entrées de l'estimateur, quantifiées : sans profil, `alongProfileM` est
  // null et c'est la progression du matcher qui sert, arrondie au même pas.
  const etaAlongM =
    guidance == null
      ? null
      : (alongProfileM ??
        Math.round(guidance.alongDistance / ETA_REFRESH_DISTANCE_M) *
          ETA_REFRESH_DISTANCE_M);
  const etaTotalM = hasProfile ? profileTotalM : (matcher?.totalDistance ?? null);
  useEffect(() => {
    if (etaAlongM == null || etaTotalM == null) return;
    const now = Date.now();
    const est = updateEta(etaStateRef.current, {
      alongM: etaAlongM,
      totalM: etaTotalM,
      activeMs: elapsedMs(timer, now),
      profile,
    });
    etaStateRef.current = est.state;
    // Arrondie à la minute pleine : l'affichage est en HH:MM, deux estimations
    // de la même minute doivent produire la MÊME valeur, sinon le bail ne mord
    // jamais.
    const arrivalMs = Math.round((now + est.remainingMin * 60_000) / 60_000) * 60_000;
    // Bail identique à `zoneFix` : l'estimation ne bouge que de minute en
    // minute, le réducteur rend `prev` à l'identique le reste du temps et
    // React abandonne alors le rendu.
    setEta((prev) =>
      prev && prev.remainingMin === est.remainingMin && prev.arrivalMs === arrivalMs
        ? prev
        : { remainingMin: est.remainingMin, arrivalMs },
    );
    // `etaTick` n'est pas lu dans le corps : c'est lui qui CADENCE l'effet
    // (le temps actif vieillit même immobile). Le retirer figerait l'ETA.
  }, [etaAlongM, etaTotalM, profile, timer, etaTick]);

  // Alerte hors-sentier : jamais en mode retour (on s'écarte volontairement).
  const offTrack = !!guidance?.offTrack && !returnTarget;
  const prevOffTrackRef = useRef(false);
  useEffect(() => {
    // Vibration seulement au franchissement (transition false → true).
    if (offTrack && !prevOffTrackRef.current) haptic.warning();
    prevOffTrackRef.current = offTrack;
  }, [offTrack]);

  // « La nuit approche » : moins d'une heure de jour, sortie en cours. Plus de
  // bandeau sur la carte — l'information descend dans la ligne secondaire du
  // bloc statut, où elle mène d'un tap au bivouac.
  const daylight = daylightLeft(weather);
  const showNight = !!guidance && !paused && daylight.nightSoon;
  const nightMinutes = showNight ? daylight.minutes : null;
  // Arrivée après la tombée de la nuit : la ligne ETA passe en ambre. Nuit déjà
  // tombée, ou temps restant estimé au-delà du jour qui reste.
  const etaAfterDark =
    daylight.nightFallen ||
    (daylight.minutes != null && eta != null && eta.remainingMin > daylight.minutes);
  const nightAlertedRef = useRef(false);
  useEffect(() => {
    if (showNight && !nightAlertedRef.current) {
      nightAlertedRef.current = true;
      haptic.warning();
    }
  }, [showNight]);

  // Réveil de sécurité : une alerte qui se lève (hors-sentier, nuit qui tombe)
  // lève aussi le rideau. Une vibration derrière un écran noir laisserait le
  // randonneur sans le message qui va avec — l'alerte doit être lisible.
  // La pause le lève aussi : elle relâche le keep-awake (voir plus haut), donc
  // l'OS éteint puis verrouille l'écran et le tap de réveil tomberait sur
  // l'écran de verrouillage. Sans keep-awake, le rideau n'a plus de raison
  // d'être — il ne ferait que piéger l'utilisateur.
  useEffect(() => {
    // Pas de cascade de rendus : le rideau est presque toujours déjà baissé à
    // false, et React abandonne le rendu quand la valeur ne change pas.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (offTrack || showNight || paused) setCurtainOn(false);
  }, [offTrack, showNight, paused]);

  // Rotations des deux flèches, quantifiées au pas de 5° : la boussole émet à
  // ~3° près, sans quantification chaque événement re-rendrait le bandeau.
  const offtrackRotation =
    guidance && orientation != null
      ? Math.round(
          headingRelativeBearing(guidance.targetBearing, orientation) / BEARING_STEP_DEG,
        ) * BEARING_STEP_DEG
      : null;
  // Cap et distance vers la cible du mode retour : un seul calcul par rendu.
  const returnVector = fix && returnTarget ? markerDistanceBearing(fix, returnTarget) : null;
  const returnRotation =
    returnVector && orientation != null
      ? Math.round(
          headingRelativeBearing(returnVector.bearingDeg, orientation) / BEARING_STEP_DEG,
        ) * BEARING_STEP_DEG
      : null;

  // Marqueurs de la carte mémoïsés hors du rendu de l'écran : POI du sentier et
  // spots ne dépendent que de leurs données, les marqueurs perso que de la liste
  // et du thème. Recréés inline, ces tableaux étaient neufs à chaque fix GPS et
  // faisaient re-rendre autant de marqueurs MapLibre pour rien.
  // `setReturnTarget` est un setter stable, donc pas une dépendance.
  const poiMarkers = useMemo(
    () =>
      (pois.data ?? []).map((poi, i) => (
        <MapMarker key={`poi-${i}`} lngLat={[poi.lng, poi.lat]}>
          <PressableScale
            onPress={() =>
              setReturnTarget({
                id: null,
                kind: poi.kind === 'camp' ? 'camp' : 'eau',
                name:
                  poi.name ??
                  t(
                    poi.kind === 'camp'
                      ? 'trail.campSite'
                      : poi.potable
                        ? 'trail.waterPotable'
                        : 'trail.waterUntreated',
                  ),
                lat: poi.lat,
                lng: poi.lng,
              })
            }
            haptic="selection"
            hitSlop={8}
            testID={`guidance-poi-${poi.kind}`}
            accessibilityLabel={
              poi.name ??
              t(
                poi.kind === 'camp'
                  ? 'trail.campSite'
                  : poi.potable
                    ? 'trail.waterPotable'
                    : 'trail.waterUntreated',
              )
            }
            style={
              poi.kind === 'camp'
                ? styles.campMarker
                : poi.potable
                  ? styles.waterMarker
                  : styles.waterMarkerUntreated
            }>
            {/* fixe : icônes sur pastilles POI (eau/camp), teintes de la fiche sentier */}
            {poi.kind === 'camp' ? (
              <CampIcon size={15} color="#ffffff" />
            ) : (
              <WaterIcon size={15} color={poi.potable ? '#ffffff' : '#208AEF'} />
            )}
          </PressableScale>
        </MapMarker>
      )),
    [pois.data],
  );
  const spotMarkers = useMemo(
    () =>
      (spots.data ?? []).map((spot, i) => (
        <MapMarker key={`spot-${i}`} lngLat={[spot.lng, spot.lat]}>
          <PressableScale
            onPress={() =>
              setReturnTarget({
                id: null,
                kind: 'spot',
                name: t('trail.suggestedSpot'),
                lat: spot.lat,
                lng: spot.lng,
              })
            }
            haptic="selection"
            hitSlop={8}
            testID="guidance-poi-spot"
            accessibilityLabel={t('trail.suggestedSpot')}
            style={[styles.spotMarker, spot.reglemente && styles.spotMarkerReglemente]}>
            {/* fixe : icône sur pastille POI spot (teinte de la fiche) */}
            <TentIcon size={15} color="#ffffff" />
          </PressableScale>
        </MapMarker>
      )),
    [spots.data],
  );
  // Appui long = supprimer le point (avec confirmation) : la poubelle du
  // bandeau retour se déclenchait par mégarde en marchant.
  const persoMarkers = useMemo(
    () =>
      markers.map((m) => (
        <MapMarker key={m.id} lngLat={[m.lng, m.lat]}>
          <PressableScale
            onPress={() => setReturnTarget(m)}
            onLongPress={() => confirmRemoveMarker(m)}
            haptic="selection"
            testID={`outing-marker-${m.kind}`}
            accessibilityLabel={m.name}
            accessibilityHint={t('outing.deleteMarker')}
            style={[
              styles.markerBadge,
              { backgroundColor: theme.backgroundElement, borderColor: theme.text },
            ]}>
            {markerIcon(m.kind, { size: 20, color: theme.text })}
          </PressableScale>
        </MapMarker>
      )),
    // `confirmRemoveMarker` n'est volontairement pas listé (il est recréé à
    // chaque rendu, il ferait tomber le mémo) : ce qu'il capture l'est en
    // revanche — `markers`, `timer` et `slug` sont exactement ce que sa
    // persistance réécrit, donc la fermeture retenue ici n'est jamais périmée.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [markers, theme, timer, slug],
  );

  const finishOuting = () => {
    const recap = snapshotOutingRecap({
      name: trail?.name ?? '',
      traveledM,
      nowMs: Date.now(),
    });
    clearActiveOuting();
    if (recap) {
      router.replace({
        pathname: '/sortie/recap',
        params: {
          slug: recap.slug,
          name: recap.name,
          elapsedMs: String(recap.elapsedMs),
          traveledM: String(recap.traveledM),
          markers: JSON.stringify(recap.markers),
        },
      });
    } else {
      router.back();
    }
  };
  const confirmFinish = () => {
    Alert.alert(t('outing.finishTitle'), t('outing.finishMessage'), [
      { text: t('outing.finishCancel'), style: 'cancel' },
      { text: t('outing.finishConfirm'), style: 'destructive', onPress: finishOuting },
    ]);
  };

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
            <ThemedText style={[styles.alertText, { color: theme.blaze }]}>
              {t('trails.loadError')}
            </ThemedText>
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
    <GestureHandlerRootView style={styles.flex}>
      <ThemedView style={styles.container}>
        {/* Header masqué sous le rideau : il vit hors du ThemedView, donc le
            voile ne peut pas le couvrir, et un bandeau clair en haut ruinerait
            la vision nocturne. Le saut de layout de la carte au réveil est le
            prix du noir intégral. Geste de retour coupé aussi : sinon le swipe
            de bord reste actif sous le voile et un frottement en poche dépile
            le guidage. */}
        <Stack.Screen
          options={{
            title: trail.name,
            headerBackTitle: '',
            headerShown: !curtainOn,
            gestureEnabled: !curtainOn,
          }}
        />

        <View style={styles.mapContainer}>
          <TrailMap
            ref={mapRef}
            line={line}
            userFix={fix}
            userCourse={orientation}
            zonesData={zonesData}
            minimalControls
            externalControls
            onFollowingChange={setFollowing}
            onCourseUpChange={setCourseUp}>
            <>
              {/* POI du sentier (eau/camp OSM) et spots bivouac suggérés :
                  mêmes pastilles que la fiche, rendus AVANT les marqueurs
                  perso pour rester dessous. Tap = cap sur le point. */}
              {poiMarkers}
              {spotMarkers}
              {persoMarkers}
              {fix && returnTarget && (
                <MapLine
                  id="return-to-marker"
                  coordinates={[
                    [fix.lng, fix.lat],
                    [returnTarget.lng, returnTarget.lat],
                  ]}
                  // fixe : tracé de guidage sur la carte (lisibilité liée au fond, pas au thème app)
                  color="#1e3a2b"
                  dashed
                />
              )}
            </>
          </TrailMap>

          {/* Bandeaux du haut de carte : il n'en reste QUE deux — le mode
              retour et la zone réglementaire sous les pieds. Le hors-sentier a
              rejoint le panneau du bas (il y remplace le bloc statut) et la
              nuit qui tombe sa ligne secondaire.
              Les deux cotes dépendent d'ailleurs :
               - top 60 = pilule Urgence (top 10, ~42 de haut) + le gap de 8 ;
               - right 10 = plus de colonne de contrôles à droite depuis
                 `externalControls`, le bandeau peut aller au bord. */}
          <View style={styles.topBanners} pointerEvents="box-none">
            {returnTarget && (
              <GuidanceReturnBanner
                target={returnTarget}
                distanceM={returnVector?.distanceM ?? null}
                rotationDeg={returnRotation}
                onClose={() => setReturnTarget(null)}
              />
            )}

            {/* Zone réglementaire sous les pieds du randonneur : pastille
                compacte, affichée SEULEMENT à l'arrêt — en marche, la carte
                doit rester nue, et l'information ne compte qu'au moment de
                planter la tente. Colorée selon le statut, tappable pour la
                règle complète. */}
            {currentZone && paused && (
              <PressableScale
                onPress={() => openZoneInfo(currentZones)}
                haptic="selection"
                testID="guidance-current-zone"
                accessibilityRole="button"
                accessibilityLabel={t('regulation.currentZone', {
                  name: currentZone.nomSite,
                })}
                style={[
                  styles.zoneChip,
                  { backgroundColor: ZONE_COLORS[currentZone.statut] },
                ]}>
                <TentIcon size={18} color={ON_INK} />
                <ThemedText type="smallBold" style={{ color: ON_INK }}>
                  {t('regulation.currentZone', { name: currentZone.nomSite })}
                </ThemedText>
              </PressableScale>
            )}
          </View>

          {/* Urgences : pilule haut-gauche (le coin est libre) — ouvre la
              feuille numéros + position en un tap. Seule pilule survivante de
              la refonte : elle doit s'atteindre sans ouvrir de menu. */}
          <PressableScale
            onPress={() => setEmergencyOpen(true)}
            haptic="selection"
            testID="guidance-emergency"
            accessibilityLabel={t('emergency.title')}
            style={[
              styles.emergencyPill,
              { backgroundColor: theme.background + 'f2', borderColor: theme.contour },
            ]}>
            <WarningIcon size={16} color={theme.blaze} />
            <Text style={[styles.pillText, { color: theme.blaze }]}>
              {t('emergency.button')}
            </Text>
          </PressableScale>

          {/* Recentrer : le seul geste de carte assez fréquent pour mériter un
              bouton permanent. Aplat encre quand le suivi est engagé — même
              facture « actif » que les ControlButton de map-controls. */}
          {fix && (
            <PressableScale
              onPress={() => mapRef.current?.recenter()}
              haptic="selection"
              testID="guidance-recenter"
              accessibilityRole="button"
              accessibilityLabel={t('map.recenter')}
              accessibilityState={{ selected: following }}
              style={[
                styles.recenterButton,
                { backgroundColor: theme.backgroundElement, borderColor: theme.contour },
                following && styles.controlActive,
              ]}>
              <TargetIcon size={24} color={following ? ON_INK : theme.text} />
            </PressableScale>
          )}

          {/* Actions : tout ce qui n'est pas permanent (profil, bivouac,
              marquer, écran nuit, fond, orientation, recadrage, zoom). */}
          <PressableScale
            onPress={() => setActionsOpen(true)}
            haptic="selection"
            testID="guidance-actions"
            accessibilityRole="button"
            accessibilityLabel={t('outing.actions')}
            style={[
              styles.actionsButton,
              { backgroundColor: theme.backgroundElement, borderColor: theme.contour },
            ]}>
            <GridIcon size={26} color={theme.text} />
          </PressableScale>

          {/* Menu monté DANS le conteneur de carte : son panneau s'ancre à
              `bottom: 88`, c'est-à-dire juste au-dessus du bouton ci-dessus.
              Le rideau reste au-dessus de lui — il est plus bas dans l'arbre,
              mais son zIndex 100 le hisse par-dessus ce conteneur-ci, dépourvu
              de zIndex. Contrepartie : son scrim ne couvre pas le panneau du
              bas, que l'on neutralise donc à la main (voir plus bas). */}
          <GuidanceActionsMenu
            open={actionsOpen}
            onClose={() => setActionsOpen(false)}
            onProfile={() => setDetailsOpen(true)}
            onBivouac={() => weatherSheetRef.current?.open()}
            onMark={openMarkerSheet}
            canMark={fix != null}
            onCurtain={() => setCurtainOn(true)}
            canCurtain={!paused}
            onToggleOrientation={() => mapRef.current?.toggleOrientation()}
            courseUp={courseUp}
            onFitTrail={() => mapRef.current?.fitTrail()}
            onZoomIn={() => mapRef.current?.zoomBy(1)}
            onZoomOut={() => mapRef.current?.zoomBy(-1)}
          />
        </View>

        {/* Panneau neutralisé pendant que le menu d'actions est ouvert : son
            scrim ne couvre que la carte (le menu y est monté, voir plus haut),
            et ce panneau est un frère POSTÉRIEUR — il se peindrait donc
            au-dessus et resterait tactile. Sans ça, menu ouvert + tiroir
            ouvert, un tap sur « Terminer » clôturait la sortie derrière le
            scrim. Coupé ici plutôt qu'en remontant le menu à la racine : son
            panneau s'ancre à `bottom: 88` du parent, et le recaler
            demanderait de connaître la hauteur — variable — de ce panneau. */}
        <SafeAreaView
          edges={['bottom']}
          style={styles.panel}
          pointerEvents={actionsOpen ? 'none' : 'auto'}>
          {permissionDenied && (
            <View style={styles.permissionBox}>
              <ThemedText style={[styles.alertText, { color: theme.blaze }]}>
                {t('outing.permissionDenied')}
              </ThemedText>
              <Button
                label={t('outing.openSettings')}
                variant="secondary"
                fullWidth
                onPress={() => {
                  void Linking.openSettings();
                }}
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

          {/* Slot d'état : le bandeau hors-sentier PREND LA PLACE du bloc
              statut (même hauteur mini, aucun saut) — écarté du tracé, la
              distance restante n'a plus de sens, seul le retour compte. */}
          {guidance &&
            (offTrack ? (
              <OfftrackBanner
                crossTrackM={guidance.crossTrackDistance}
                rotationDeg={offtrackRotation}
              />
            ) : (
              <GuidanceStatusBlock
                remainingM={guidance.remainingDistance}
                unit={unit}
                etaArrivalMs={eta?.arrivalMs ?? null}
                etaAfterDark={etaAfterDark}
                altitudeM={rawElevation != null ? Math.round(rawElevation) : null}
                paused={paused}
                nightMinutes={nightMinutes}
                onNightPress={() => weatherSheetRef.current?.open()}
                gpsAccuracyM={gpsAccuracyM}
              />
            ))}

          {/* Pente à venir : masquée hors du tracé (elle décrit le profil du
              sentier) et quand il n'y a plus rien de pentu devant. */}
          {guidance && upcoming && !guidance.offTrack && (
            <ThemedText
              type="small"
              themeColor="textSecondary"
              numberOfLines={1}
              testID="outing-next-segment">
              {slopeLine(upcoming, unit)}
            </ThemedText>
          )}

          <GuidanceDetailsDrawer
            open={detailsOpen}
            onToggle={() => setDetailsOpen((v) => !v)}
            traveledM={guidance?.alongDistance ?? null}
            crossTrackM={guidance?.crossTrackDistance ?? null}
            timer={timer}
            paused={paused}
            unit={unit}
            onUnitChange={setUnit}
            profile={profile}
            line={line}
            alongProfileM={alongProfileM}
            traverse={traverse}
            onTogglePause={togglePause}
            onFinish={confirmFinish}
          />
        </SafeAreaView>

        <GuidanceWeatherSheet
          ref={weatherSheetRef}
          weather={weather}
          spots={spots.data}
          pois={pois.data}
          traveledM={sheetTraveledM}
        />

        {/* Feuille urgences : numéros de secours + position à transmettre.
            Ouverte par la pilule « Urgence » de la carte. */}
        <Modal
          visible={emergencyOpen}
          transparent
          animationType="slide"
          onRequestClose={() => setEmergencyOpen(false)}>
          <View style={styles.flex}>
            <Pressable
              style={styles.sheetBackdrop}
              onPress={() => setEmergencyOpen(false)}
            />
            <View
              style={[styles.sheet, { backgroundColor: theme.background }]}
              testID="emergency-sheet">
              <View style={styles.handleWrap}>
                <View style={[styles.handle, { backgroundColor: theme.contour }]} />
              </View>
              <EmergencyCard coords={fix} />
              <Button
                label={t('outing.markerCancel')}
                variant="ghost"
                fullWidth
                onPress={() => setEmergencyOpen(false)}
                testID="emergency-close"
              />
            </View>
          </View>
        </Modal>

        {/* Sheet de pose de marqueur : presets + nom libre. */}
        <Modal
          visible={markSheetOpen}
          transparent
          animationType="slide"
          onRequestClose={closeMarkerSheet}>
          <GestureHandlerRootView style={styles.flex}>
            <Pressable style={styles.sheetBackdrop} onPress={closeMarkerSheet} />
            <GestureDetector gesture={markerPan}>
              <Animated.View
                style={[
                  styles.sheet,
                  markerSheetStyle,
                  { backgroundColor: theme.background },
                ]}
                testID="marker-sheet">
                <View style={styles.handleWrap}>
                  <View style={[styles.handle, { backgroundColor: theme.contour }]} />
                </View>
                <ThemedText type="subtitle">{t('outing.markTitle')}</ThemedText>
                {(['tente', 'amis', 'vue'] as const).map((kind) => (
                  <PressableScale
                    key={kind}
                    onPress={() => addMarker(kind, t(`outing.markerPresets.${kind}`))}
                    haptic="selection"
                    testID={`marker-kind-${kind}`}
                    style={[styles.presetRow, { borderColor: theme.contour }]}>
                    {markerIcon(kind, { size: 20, color: theme.text })}
                    <ThemedText>{t(`outing.markerKinds.${kind}`)}</ThemedText>
                  </PressableScale>
                ))}
                <View style={styles.customRow}>
                  <TextInput
                    value={customName}
                    onChangeText={setCustomName}
                    placeholder={t('outing.markerNamePlaceholder')}
                    placeholderTextColor={theme.textSecondary}
                    style={[styles.customInput, { color: theme.text, borderColor: theme.contour }]}
                    testID="marker-custom-name"
                  />
                  <PressableScale
                    onPress={() =>
                      addMarker('autre', customName.trim() || t('outing.markerDefaultName'))
                    }
                    haptic="selection"
                    testID="marker-kind-autre"
                    accessibilityLabel={t('outing.markerKinds.autre')}
                    style={styles.autreBtn}>
                    <PinIcon size={18} color={ON_INK} />
                  </PressableScale>
                </View>
                <Button
                  label={t('outing.markerCancel')}
                  variant="ghost"
                  fullWidth
                  onPress={closeMarkerSheet}
                  testID="marker-cancel"
                />
              </Animated.View>
            </GestureDetector>
          </GestureHandlerRootView>
        </Modal>

        {/* Rideau d'économie d'écran : DERNIER enfant, donc au-dessus de la
            carte, des bandeaux et du menu d'actions. Les Modal natifs
            (urgences, marqueur) passeraient par-dessus — acceptable : on ne
            baisse le rideau que volontairement, feuilles fermées. */}
        <ScreenCurtain visible={curtainOn} onWake={() => setCurtainOn(false)} />
      </ThemedView>
    </GestureHandlerRootView>
  );
}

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
  flex: {
    flex: 1,
  },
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
  // Pilule « Urgence », haut-gauche de la carte : thémée comme MapStyleToggle
  // (crème en clair, encre en sombre). Couleurs inlinées via le thème.
  emergencyPill: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderWidth: 1,
    shadowColor: '#000000', // fixe : ombre portée
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  // Bouton rond « Recentrer », bas-droite : plus gros que les 44 pt des
  // ControlButton, il se touche sans regarder, pouce sur le bord de l'écran.
  //
  // ATTENTION, cotes solidaires de `trail-map.tsx` — les DEUX attributions du
  // fond de carte sont écartées en fonction de ce bouton et de son voisin
  // `actionsButton`, qui occupent les deux coins du bas :
  //  - la mention TEXTE (Plan IGN) relevée à `attributionAboveControls`
  //    (bottom 84 = sommet du bouton Actions, 76, + 8) ;
  //  - le BOUTON D'ATTRIBUTION NATIF MapLibre (seule mention ODbL sur le fond
  //    par défaut, qui n'a pas de texte) renvoyé en haut-droite via
  //    `EXTERNAL_ATTRIBUTION_POSITION`.
  // Grandir ou déplacer l'un des deux boutons SANS revoir ces cotes remet une
  // mention de licence dessous — ce qui revient à ne plus l'afficher.
  recenterButton: {
    position: 'absolute',
    bottom: 16,
    right: 16,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    shadowColor: '#000000', // fixe : ombre portée
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  // Aplat encre vert sapin, identique clair/sombre : marque l'état actif (suivi
  // engagé), comme les ControlButton de map-controls.
  controlActive: {
    backgroundColor: INK_SOLID,
    borderColor: INK_SOLID,
  },
  // Bouton rond « Actions », bas-gauche : légèrement plus gros que Recentrer,
  // c'est la porte d'entrée de tout ce que la carte ne montre plus.
  actionsButton: {
    position: 'absolute',
    bottom: 16,
    left: 16,
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    shadowColor: '#000000', // fixe : ombre portée
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  // Pastilles POI/spots : teintes scéniques fixes (mêmes que la carte de la
  // fiche sentier), volontairement non thémées pour rester lisibles sur tout fond.
  spotMarker: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#ffffff', // fixe : marqueur POI (bordure blanche)
    backgroundColor: '#2e7d46', // fixe : marqueur POI spot bivouac
    alignItems: 'center',
    justifyContent: 'center',
  },
  // fixe : même orange que la couche zones (spot en zone réglementée)
  spotMarkerReglemente: {
    backgroundColor: '#e67e22',
  },
  waterMarker: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#ffffff', // fixe : marqueur POI (bordure blanche)
    backgroundColor: '#208AEF', // fixe : marqueur POI eau
    alignItems: 'center',
    justifyContent: 'center',
  },
  waterMarkerUntreated: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#208AEF', // fixe : marqueur POI eau non traitée
    backgroundColor: '#f6f3ea', // fixe : marqueur POI eau non traitée
    alignItems: 'center',
    justifyContent: 'center',
  },
  campMarker: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#ffffff', // fixe : marqueur POI (bordure blanche)
    backgroundColor: '#b26a00', // fixe : marqueur POI camp (ambre)
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Marqueur perso (« ma tente est ici ») : badge papier/encre thémé inline
  // (fond backgroundElement + anneau encre theme.text), pas une pastille POI.
  markerBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    shadowColor: '#000000', // fixe : ombre portée
    shadowOpacity: 0.25,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  topBanners: {
    position: 'absolute',
    top: 60,
    left: 10,
    right: 10,
    gap: Spacing.two,
  },
  // Pastille de zone : épouse son contenu au lieu de tenir toute la largeur —
  // c'est une information contextuelle, pas une alerte.
  zoneChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    shadowColor: '#000000', // fixe : ombre portée
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.35)', // fixe : scrim de la sheet
  },
  sheet: {
    padding: Spacing.four,
    paddingBottom: Spacing.six,
    gap: Spacing.two,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  handleWrap: {
    alignItems: 'center',
    paddingBottom: Spacing.two,
  },
  handle: {
    width: 40,
    height: 5,
    borderRadius: 999,
  },
  presetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    height: 48,
    paddingHorizontal: Spacing.three,
    borderWidth: 1.5,
    borderRadius: Radii.pill,
  },
  customRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  customInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 15,
  },
  autreBtn: {
    width: 44,
    height: 44,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: INK_SOLID, // fixe : bouton encre, invariant clair/sombre
  },
  panel: {
    padding: Spacing.four,
    gap: Spacing.three,
  },
  permissionBox: {
    gap: Spacing.three,
  },
  waitingRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    alignItems: 'center',
  },
  alertText: {
    fontWeight: '600',
  },
});
