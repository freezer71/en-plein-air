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
  FadeInDown,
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
  elevationAtM,
  formatDistanceIn,
  formatDistanceM,
  formatDurationMin,
  haversineDistance,
  isPaused,
  markerDistanceBearing,
  multiPolygonBounds,
  nextSlopeAt,
  pauseTimer,
  pointInMultiPolygon,
  resumeTimer,
  segmentStats,
  startTimer,
  type GuidanceState,
  type LatLng,
  type OutingMarker,
  type OutingTimer,
} from '@epa/core';
import {
  GuidanceWeatherSheet,
  type GuidanceWeatherSheetHandle,
} from '@/components/guidance-weather-sheet';
import {
  CampIcon,
  CloseIcon,
  MountainIcon,
  PeopleIcon,
  PhotoIcon,
  PinIcon,
  SunsetIcon,
  TentIcon,
  TrashIcon,
  WarningIcon,
  WaterIcon,
  type IconProps,
} from '@/components/icons';
import { ElevationProfile } from '@/components/elevation-profile';
import { EmergencyCard } from '@/components/emergency-card';
import { OutingClock } from '@/components/outing-clock';
import { ScreenCurtain } from '@/components/screen-curtain';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { PressableScale } from '@/components/ui/pressable-scale';
import { ThemedView } from '@/components/themed-view';
import { MapLine, MapMarker, TrailMap } from '@/components/trail-map';
import { ZONE_COLORS } from '@/components/zones-layer';
import { Fonts, INK_SOLID, ON_INK, Radii, Spacing } from '@/constants/theme';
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

const SNAP_SPRING = { damping: 24, stiffness: 260, mass: 0.7 } as const;

/**
 * Pas de ré-échantillonnage de la position servant au croisement avec les zones
 * réglementaires, en mètres. Le test point-dans-polygone parcourt des milliers
 * de sommets INPN : le refaire à chaque fix (~1/s) ne change jamais la réponse,
 * deux fix consécutifs tombant dans la même zone.
 */
const ZONE_REFRESH_DISTANCE_M = 20;

/**
 * Cible du mode « cap sur un point » : marqueur perso (supprimable) ou POI du
 * sentier (eau/camp OSM, spot bivouac suggéré — id null, non supprimable).
 */
type ReturnTarget =
  | OutingMarker
  | { id: null; kind: 'eau' | 'camp' | 'spot'; name: string; lat: number; lng: number };

/** Du plus restrictif au moins restrictif : c'est l'interdiction qui prime. */
function zoneSeverity(statut: ZoneFeatureProperties['statut']): number {
  return statut === 'interdit' ? 0 : statut === 'reglemente' ? 1 : 2;
}

/** Icône du marqueur ou de la cible selon son type. */
function markerIcon(kind: ReturnTarget['kind'], props: IconProps) {
  switch (kind) {
    case 'tente':
      return <TentIcon {...props} />;
    case 'amis':
      return <PeopleIcon {...props} />;
    case 'vue':
      return <PhotoIcon {...props} />;
    case 'eau':
      return <WaterIcon {...props} />;
    case 'camp':
      return <CampIcon {...props} />;
    case 'spot':
      return <TentIcon {...props} />;
    default:
      return <PinIcon {...props} />;
  }
}

/**
 * Écran de guidage (premier plan) : position GPS en continu → TrackMatcher →
 * flèche vers le tracé, écart et distance restante. Écran maintenu allumé
 * pendant la sortie ; alertes hors-sentier et « nuit qui tombe » incarnées ;
 * panneau météo en bottom sheet ; récap à la fin.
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
  // Panneau urgences (numéros + position), ouvert par la pilule sur la carte.
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  // Rideau d'économie d'écran : voile noir plein écran, le guidage continue
  // derrière. Toujours retombé au réveil (jamais persisté).
  const [curtainOn, setCurtainOn] = useState(false);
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

  // Rappel de responsabilité au début du guidage : visible tant qu'on attend le
  // GPS, puis quelques secondes une fois le premier point reçu. Non bloquant —
  // rien à acquitter, il s'efface tout seul. Un unique timer au montage plutôt
  // qu'une comparaison à l'horloge : le chrono ne re-rend plus l'écran.
  const [safetyExpired, setSafetyExpired] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSafetyExpired(true), 15_000);
    return () => clearTimeout(id);
  }, []);
  const showSafetyDisclaimer = !guidance || !safetyExpired;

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

  // Sheet de pose de marqueur : swipe vers le bas pour fermer (poignée).
  const markerTy = useSharedValue(0);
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
  // repli « relatif au nord ». Sert à la flèche ET au pointeur de position.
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
      ? Math.round(((guidance.alongDistance / matcher.totalDistance) * profileTotalM) / 10) * 10
      : null;
  const upcoming = useMemo(
    () =>
      profile != null && segments.length > 0 && alongProfileM != null
        ? nextSlopeAt(profile, segments, alongProfileM)
        : null,
    [profile, segments, alongProfileM],
  );
  // Unité d'affichage des distances du panneau (km/m), basculée d'un tap sur
  // les stats. L'Écart reste sur le format adaptatif : c'est une précision de
  // guidage, toujours en mètres en usage réel.
  const unit = useDistanceUnit((s) => s.unit);
  const toggleUnit = useDistanceUnit((s) => s.toggle);
  const unitToggleLabel = t('outing.unitToggle', {
    next: t(unit === 'km' ? 'outing.unitM' : 'outing.unitKm'),
  });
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
  // Carte du profil sous les stats : repliée par défaut (la carte prime en
  // marche), dépliée à la demande par la pilule « Profil ».
  const [profileOpen, setProfileOpen] = useState(false);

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

  // Alerte hors-sentier : jamais en mode retour (on s'écarte volontairement).
  const offTrack = !!guidance?.offTrack && !returnTarget;
  const prevOffTrackRef = useRef(false);
  useEffect(() => {
    // Vibration seulement au franchissement (transition false → true).
    if (offTrack && !prevOffTrackRef.current) haptic.warning();
    prevOffTrackRef.current = offTrack;
  }, [offTrack]);

  // Bandeau « la nuit approche » : moins d'une heure de jour, sortie en cours.
  const daylight = daylightLeft(weather);
  const showNight = !!guidance && !paused && daylight.nightSoon;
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
  const persoMarkers = useMemo(
    () =>
      markers.map((m) => (
        <MapMarker key={m.id} lngLat={[m.lng, m.lat]}>
          <PressableScale
            onPress={() => setReturnTarget(m)}
            haptic="selection"
            testID={`outing-marker-${m.kind}`}
            accessibilityLabel={m.name}
            style={[
              styles.markerBadge,
              { backgroundColor: theme.backgroundElement, borderColor: theme.text },
            ]}>
            {markerIcon(m.kind, { size: 20, color: theme.text })}
          </PressableScale>
        </MapMarker>
      )),
    [markers, theme],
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
            line={line}
            userFix={fix}
            userCourse={orientation}
            zonesData={zonesData}
            minimalControls>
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

          {/* Bandeaux d'alerte empilés en haut de la carte. */}
          <View style={styles.topBanners} pointerEvents="box-none">
            {/* Mode retour : bandeau distance vers le point marqué. */}
            {returnTarget && (
              <View style={styles.returnBanner} testID="return-banner">
                {markerIcon(returnTarget.kind, { size: 18, color: ON_INK })}
                <ThemedText
                  type="smallBold"
                  style={[styles.returnText, { color: ON_INK }]}
                  testID="return-distance">
                  {t('outing.backToMarker', {
                    name: returnTarget.name,
                    distance: fix
                      ? formatDistanceM(markerDistanceBearing(fix, returnTarget).distanceM)
                      : '…',
                  })}
                </ThemedText>
                {/* Suppression : seulement pour les marqueurs perso — les POI
                    du sentier (id null) ne se suppriment pas. */}
                {returnTarget.id != null && (
                  <PressableScale
                    onPress={() => {
                      if (returnTarget.id != null) removeMarker(returnTarget.id);
                    }}
                    haptic="warning"
                    testID="return-delete"
                    accessibilityLabel={t('outing.deleteMarker')}
                    style={styles.returnAction}>
                    <TrashIcon size={18} color={ON_INK} />
                  </PressableScale>
                )}
                <PressableScale
                  onPress={() => setReturnTarget(null)}
                  haptic="selection"
                  testID="return-close"
                  accessibilityLabel={t('outing.stopReturn')}
                  style={styles.returnAction}>
                  <CloseIcon size={18} color={ON_INK} />
                </PressableScale>
              </View>
            )}

            {offTrack && (
              <Animated.View
                entering={FadeInDown.duration(220)}
                style={[styles.alertBanner, { backgroundColor: theme.blaze }]}
                testID="outing-offtrack">
                <WarningIcon size={20} color={ON_INK} />
                <ThemedText type="smallBold" style={[styles.bannerText, { color: ON_INK }]}>
                  {t('outing.offTrack')}
                </ThemedText>
              </Animated.View>
            )}

            {showNight && (
              <Animated.View
                entering={FadeInDown.duration(220)}
                style={[styles.alertBanner, styles.nightBanner]}
                testID="outing-night">
                <SunsetIcon size={20} color={ON_INK} />
                <ThemedText type="smallBold" style={[styles.bannerText, { color: ON_INK }]}>
                  {t('outing.nightBanner', {
                    left: formatDurationMin(daylight.minutes ?? 0),
                  })}
                </ThemedText>
              </Animated.View>
            )}

            {/* Zone réglementaire sous les pieds du randonneur : pastille
                compacte (l'information n'est pas urgente pendant la marche,
                elle le devient au moment de planter la tente), colorée selon
                le statut et tappable pour la règle complète. Rien ne s'affiche
                hors zone. */}
            {currentZone && (
              <PressableScale
                onPress={() => openZoneInfo(currentZones)}
                haptic="selection"
                testID="guidance-current-zone"
                accessibilityRole="button"
                accessibilityLabel={t('regulation.currentZone', {
                  name: currentZone.nomSite,
                })}
                style={[
                  styles.alertBanner,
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

          {/* Panneau météo & bivouac, ouvert par la pilule en bas de carte. */}
          <PressableScale
            onPress={() => weatherSheetRef.current?.open()}
            haptic="selection"
            testID="guidance-weather"
            accessibilityLabel={t('outing.panelTitle')}
            style={[
              styles.weatherPill,
              { backgroundColor: theme.background + 'f2', borderColor: theme.contour },
            ]}>
            <SunsetIcon size={16} color={theme.text} />
            <Text style={[styles.pillText, { color: theme.text }]}>
              {t('outing.weatherButton')}
            </Text>
          </PressableScale>

          {/* Poser un marqueur à la position GPS courante. */}
          {fix && (
            <PressableScale
              onPress={() => setMarkSheetOpen(true)}
              haptic="selection"
              testID="outing-mark"
              accessibilityLabel={t('outing.markTitle')}
              style={[
                styles.markPill,
                { backgroundColor: theme.background + 'f2', borderColor: theme.contour },
              ]}>
              <PinIcon size={16} color={theme.text} />
              <Text style={[styles.pillText, { color: theme.text }]}>{t('outing.mark')}</Text>
            </PressableScale>
          )}

          {/* Économie d'écran : baisse le rideau noir sur le guidage (le GPS,
              le chrono et les alertes continuent derrière). Masquée à la pause :
              le keep-awake y est relâché, l'écran se verrouillerait sous le
              voile et le tap de réveil tomberait sur l'écran de verrouillage. */}
          {!paused && (
            <PressableScale
              onPress={() => setCurtainOn(true)}
              haptic="selection"
              testID="outing-curtain"
              accessibilityLabel={t('outing.curtain')}
              style={[
                styles.curtainPill,
                { backgroundColor: theme.background + 'f2', borderColor: theme.contour },
              ]}>
              <SunsetIcon size={16} color={theme.text} />
              <Text style={[styles.pillText, { color: theme.text }]}>{t('outing.curtain')}</Text>
            </PressableScale>
          )}

          {/* Profil altimétrique du sentier, replié/déplié dans le panneau du
              bas. Rien à ouvrir si le sentier n'a pas de profil (import OSM
              sans MNT) : la pilule disparaît alors, plutôt qu'une carte vide. */}
          {hasProfile && (
            <PressableScale
              onPress={() => setProfileOpen((v) => !v)}
              haptic="selection"
              testID="guidance-profile-pill"
              accessibilityLabel={t('outing.profileButton')}
              accessibilityState={{ expanded: profileOpen }}
              style={[
                styles.profilePill,
                { backgroundColor: theme.background + 'f2', borderColor: theme.contour },
              ]}>
              <MountainIcon size={16} color={theme.text} />
              <Text style={[styles.pillText, { color: theme.text }]}>
                {t('outing.profileButton')}
              </Text>
            </PressableScale>
          )}

          {/* Urgences : pilule haut-gauche (le coin est libre, IGN vit à
              droite) — ouvre la feuille numéros + position en un tap. */}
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
        </View>

        <SafeAreaView edges={['bottom']} style={styles.panel}>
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

          {showSafetyDisclaimer && (
            <ThemedText
              type="small"
              themeColor="textSecondary"
              testID="outing-safety-disclaimer">
              {t('safety.disclaimerShort')}
            </ThemedText>
          )}

          {/* Profil altimétrique déplié à la demande, curseur posé sur la
              position courante — le randonneur voit d'un coup d'œil ce qui
              reste à grimper. Pas de scrub ici : l'écran est manipulé en
              marche, le geste appartient à la carte. */}
          {profileOpen && hasProfile && (
            <View
              testID="guidance-profile-card"
              style={[styles.profileCard, { borderColor: theme.contour }]}>
              <ElevationProfile profile={profile} line={line} positionM={alongProfileM} />
              {/* Récap du tronçon traversé et de ce qui attend — absent tant
                  qu'aucun fix GPS n'a situé le randonneur sur le profil. */}
              {traverse && alongProfileM != null && (
                <View style={styles.profileSummary}>
                  <ThemedText
                    type="small"
                    themeColor="textSecondary"
                    numberOfLines={1}
                    testID="outing-profile-passe">
                    {t('outing.profilePast', {
                      distance: formatDistanceIn(unit, alongProfileM),
                      dplus: Math.round(traverse.passe.ascentM),
                      dminus: Math.round(traverse.passe.descentM),
                    })}
                  </ThemedText>
                  <ThemedText
                    type="small"
                    themeColor="textSecondary"
                    numberOfLines={1}
                    testID="outing-profile-avenir">
                    {t('outing.profileAhead', {
                      distance: formatDistanceIn(unit, profileTotalM - alongProfileM),
                      dplus: Math.round(traverse.avenir.ascentM),
                      dminus: Math.round(traverse.avenir.descentM),
                    })}
                  </ThemedText>
                </View>
              )}
            </View>
          )}

          {guidance && (
            <>
              {/* Pente à venir : masquée quand il n'y a plus rien de pentu
                  devant (sentier plat, arrivée proche, profil absent). */}
              {upcoming && (
                <ThemedText
                  type="small"
                  themeColor="textSecondary"
                  numberOfLines={1}
                  testID="outing-next-segment">
                  {upcoming.kind === 'montee'
                    ? t('outing.nextClimb', {
                        distance: formatDistanceIn(unit, upcoming.aheadDistanceM),
                        dplus: Math.round(upcoming.aheadElevationM),
                        level: t(`outing.slopeLevels.${upcoming.level}`),
                      })
                    : t('outing.nextDescent', {
                        distance: formatDistanceIn(unit, upcoming.aheadDistanceM),
                        dminus: Math.round(upcoming.aheadElevationM),
                        level: t(`outing.slopeLevels.${upcoming.level}`),
                      })}
                </ThemedText>
              )}

              {/* Un tap sur n'importe quelle stat de distance bascule km/m
                  (les trois d'un coup) ; la colonne Temps reste inerte.
                  Le Pressable regroupe ses enfants en un seul élément
                  d'accessibilité : le testID vit donc sur le wrapper (les ids
                  enfants seraient invisibles pour VoiceOver et Maestro), le
                  libellé se concatène depuis les textes enfants et l'action de
                  bascule s'annonce en hint. */}
              <View style={styles.statsRow}>
                <PressableScale
                  style={styles.stat}
                  haptic="selection"
                  onPress={toggleUnit}
                  testID="outing-traveled"
                  accessibilityHint={unitToggleLabel}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {t('outing.traveled')}
                  </ThemedText>
                  <ThemedText style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
                    {formatDistanceIn(unit, guidance.alongDistance)}
                  </ThemedText>
                </PressableScale>
                <PressableScale
                  style={styles.stat}
                  haptic="selection"
                  onPress={toggleUnit}
                  testID="outing-remaining"
                  accessibilityHint={unitToggleLabel}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {t('outing.remaining')}
                  </ThemedText>
                  <ThemedText style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
                    {formatDistanceIn(unit, guidance.remainingDistance)}
                  </ThemedText>
                </PressableScale>
                <PressableScale
                  style={styles.stat}
                  haptic="selection"
                  onPress={toggleUnit}
                  testID="outing-crosstrack"
                  accessibilityHint={unitToggleLabel}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {t('outing.offTrackDistance')}
                  </ThemedText>
                  <ThemedText style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
                    {formatDistanceM(guidance.crossTrackDistance)}
                  </ThemedText>
                </PressableScale>
                <View style={styles.stat}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {t('outing.elapsed')}
                  </ThemedText>
                  <OutingClock timer={timer} dimmed={paused} />
                </View>
              </View>
            </>
          )}

          {/* Secours à portée pendant la sortie : les coordonnées affichées
              sont le fix GPS live, à dicter ou à envoyer au 114. */}

          <View style={styles.actionsRow}>
            <View style={styles.flex}>
              <Button
                label={paused ? t('outing.resume') : t('outing.pause')}
                variant="secondary"
                fullWidth
                onPress={togglePause}
                testID="outing-pause"
              />
            </View>
            <View style={styles.flex}>
              <Button
                label={t('outing.finish')}
                variant="danger"
                fullWidth
                onPress={confirmFinish}
                testID="outing-finish"
              />
            </View>
          </View>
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
            carte, des bandeaux et des pilules. Les Modal natifs (urgences,
            marqueur) passeraient par-dessus — acceptable : on ne baisse le
            rideau que volontairement, feuilles fermées. */}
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
  // Pilule flottante sur la carte, thémée comme MapStyleToggle (crème en clair,
  // encre en sombre) — posée au-dessus du logo MapLibre et de l'attribution.
  // Couleurs (fond translucide + bordure + texte) inlinées via le thème.
  // Pilule « Urgence », haut-gauche de la carte (IGN occupe le haut-droite).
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
  weatherPill: {
    position: 'absolute',
    bottom: 44,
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
  // Pilule « Marquer », empilée au-dessus de la pilule météo.
  markPill: {
    position: 'absolute',
    bottom: 96,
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
  // Pilule « Écran nuit », troisième de la colonne bas-gauche (météo 44,
  // marquer 96, rideau 148, profil 200 : même pas de 52 pour les quatre).
  curtainPill: {
    position: 'absolute',
    bottom: 148,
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
  // Pilule « Profil », en haut de la colonne bas-gauche.
  profilePill: {
    position: 'absolute',
    bottom: 200,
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
  // Les alertes se posent SOUS la rangée de pilules du haut, jamais dessus :
  // une alerte doit rester lisible en entier, et le bouton Urgence atteignable
  // au même instant. Les deux cotes dépendent d'ailleurs — à revoir ensemble si
  // l'un des deux bouge :
  //  - top 60  = pilule Urgence (top 10, ~42 de haut) + le gap habituel de 8 ;
  //  - right 62 = colonne de contrôles de map-controls.tsx (right 10, large de
  //    44) + 8, sinon le bandeau passerait sous le stepper de zoom.
  topBanners: {
    position: 'absolute',
    top: 60,
    left: 10,
    right: 62,
    gap: Spacing.two,
  },
  alertBanner: {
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
  // Épouse son contenu au lieu de tenir toute la largeur : c'est une
  // information contextuelle, pas une alerte au même rang que le hors-sentier.
  zoneChip: {
    alignSelf: 'flex-start',
  },
  nightBanner: {
    backgroundColor: '#b26a00', // fixe : bandeau d'alerte ambre (nuit qui tombe)
  },
  // Texte posé sur un aplat plein (blaze hors-sentier / ambre nuit) : couleur
  // ON_INK inlinée dans le JSX.
  bannerText: {
    flex: 1,
  },
  returnBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: 'rgba(30, 58, 43, 0.95)', // fixe : aplat encre INK_SOLID, invariant clair/sombre
    shadowColor: '#000000', // fixe : ombre portée
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  // Texte sur l'aplat encre : couleur ON_INK inlinée dans le JSX.
  returnText: {
    flex: 1,
  },
  returnAction: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.15)', // fixe : voile semi-transparent sur l'encre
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
  // Carte du profil dépliée dans le panneau : même facture que celle de la
  // fiche sentier (fond hérité du panneau, bordure fine, rayon carte).
  profileCard: {
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.three,
  },
  // Récap passé/à venir sous la courbe du profil.
  profileSummary: {
    marginTop: Spacing.two,
    gap: 2,
  },
  statsRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  stat: {
    flex: 1,
    gap: 2,
  },
  // 30 et non 38 depuis le passage à quatre colonnes : à 38, une colonne fait
  // 82 pt et « 3,8 km » n'y tient pas — `adjustsFontSizeToFit` le rétrécissait
  // seul, tandis que le chrono (« 0:16 », plus court) restait à taille pleine.
  // La rangée s'en trouvait dépareillée, le Temps criant plus fort que le reste.
  // Taille à garder synchronisée avec la copie de `outing-clock.tsx`.
  statValue: {
    fontFamily: Fonts.display,
    fontSize: 30,
    lineHeight: 36,
    fontVariant: ['tabular-nums'],
  },
  actionsRow: {
    flexDirection: 'row',
    gap: Spacing.three,
  },
});
