import { forwardRef, memo, useEffect, useImperativeHandle, useState } from 'react';
import { Dimensions, Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  formatDistanceM,
  formatDurationMin,
  nextBivouacSpot,
  weatherCodeInfo,
} from '@epa/core';
import { CloseIcon, Icon, SunsetIcon, TentIcon, WaterIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { WeatherChart } from '@/components/weather-chart';
import { WeatherTimeline } from '@/components/weather-timeline';
import { Radii, Spacing } from '@/constants/theme';
import type { BivouacSpot, Forecast, TrailPoi } from '@/features/trails/api';
import { daylightLeft, localNowIso } from '@/features/outing/daylight';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

interface Props {
  weather: Forecast | null;
  spots: BivouacSpot[] | null;
  /** POI OSM du sentier (points d'eau, aires de bivouac). */
  pois: TrailPoi[] | null;
  /** Distance parcourue le long du tracé (null tant que pas de fix GPS). */
  traveledM: number | null;
  /**
   * Heure courante « YYYY-MM-DDTHH:MM » — injectable pour les tests. Non
   * fournie, la feuille tient sa propre heure tant qu'elle est ouverte (voir
   * `tickNow` plus bas) ; fournie, elle reste prioritaire.
   */
  now?: string;
}

/** Poignée impérative : la pilule de guidage appelle `open()`. */
export interface GuidanceWeatherSheetHandle {
  open: () => void;
}

/** Heures entières écoulées depuis un horodatage ISO (fraîcheur météo). */
function hoursSince(fetchedAt: string): number {
  return Math.floor((Date.now() - new Date(fetchedAt).getTime()) / 3_600_000);
}

const SCREEN_H = Dimensions.get('window').height;
const H_HIGH = Math.round(SCREEN_H * 0.8);
const H_LOW = Math.round(SCREEN_H * 0.3);
const EXPANDED = 0;
const COLLAPSED = H_HIGH - H_LOW;
const CLOSED = H_HIGH;
const FLING = 700;
const OPEN_SPRING = { damping: 22, stiffness: 220, mass: 0.7 } as const;
const SNAP_SPRING = { damping: 24, stiffness: 260, mass: 0.7 } as const;
/** Cadence de l'horloge interne de la feuille ouverte, en ms (voir `tickNow`). */
const TICK_MS = 30_000;

type Snap = 'collapsed' | 'expanded';

/**
 * Panneau « Météo & bivouac » du guidage sous forme de bottom sheet MAISON
 * (gesture-handler + Reanimated, sans dépendance de sheet) : deux snap points
 * — ~30 % (l'essentiel : jour restant, prochain spot, prochain point d'eau)
 * et ~80 % (graphe + frise horaire). La carte reste visible et utilisable
 * derrière au snap bas (pas de backdrop) ; un backdrop léger, dismissable,
 * apparaît au snap haut. Fermable au geste (swipe/fling bas) comme au bouton
 * (croix, testID guidance-weather-close) — indispensable pour VoiceOver.
 *
 * Piloté en impératif (`ref.open()`) plutôt que par une prop `visible` +
 * effet : muter une shared value dans un effet est proscrit sous React
 * Compiler. L'ouverture/fermeture se fait donc dans des gestionnaires.
 *
 * Enveloppé dans `memo` (qui se compose avec le `forwardRef` ci-dessous) :
 * l'écran de guidage se re-rend à chaque fix GPS, et sans cela la feuille — même
 * fermée — refaisait tout son travail de hooks une fois par seconde. Ses props
 * sont volontairement stables entre deux fix (distance parcourue arrondie côté
 * appelant), donc le re-rendu n'a lieu que quand l'affichage change vraiment. La
 * contrepartie — plus d'horloge extérieure pour le « jour restant » — est prise
 * en charge par le tick interne de 30 s, actif seulement feuille ouverte.
 */
export const GuidanceWeatherSheet = memo(
  forwardRef<GuidanceWeatherSheetHandle, Props>(function GuidanceWeatherSheet(
    { weather, spots, pois, traveledM, now },
    ref,
  ) {
    const theme = useTheme();
    const insets = useSafeAreaInsets();

    const [mounted, setMounted] = useState(false);
    const [snap, setSnap] = useState<Snap>('collapsed');
    const ty = useSharedValue(CLOSED);
    const startY = useSharedValue(0);

    // Horloge interne de la feuille : sous `memo`, ses props ne bougent plus
    // entre deux fix GPS, donc plus rien ne rafraîchissait le « jour restant »
    // d'une feuille laissée ouverte à l'arrêt. Un tick de 30 s suffit (la valeur
    // s'affiche à la minute) et ne vit que pendant que la feuille est montée :
    // fermée, elle ne consomme rien.
    const [tickNow, setTickNow] = useState(() => localNowIso());
    useEffect(() => {
      if (!mounted) return;
      const id = setInterval(() => setTickNow(localNowIso()), TICK_MS);
      return () => clearInterval(id);
    }, [mounted]);
    const nowIso = now ?? tickNow;

    useImperativeHandle(ref, () => ({
      open: () => {
        setMounted(true);
        setSnap('collapsed');
        // Réveil : l'heure est remise à jour à l'ouverture, sans attendre le
        // premier tick.
        setTickNow(localNowIso());
        ty.value = withSpring(COLLAPSED, OPEN_SPRING);
      },
    }));

    const close = () => {
      ty.value = withTiming(CLOSED, { duration: 200 }, (finished) => {
        'worklet';
        if (finished) runOnJS(setMounted)(false);
      });
    };

    const collapse = () => {
      ty.value = withSpring(COLLAPSED, SNAP_SPRING);
      setSnap('collapsed');
    };

    const pan = Gesture.Pan()
      .activeOffsetY([-12, 12])
      .onStart(() => {
        startY.value = ty.value;
      })
      .onUpdate((e) => {
        ty.value = Math.min(Math.max(startY.value + e.translationY, EXPANDED), CLOSED);
      })
      .onEnd((e) => {
        const cur = ty.value;
        const v = e.velocityY;
        let target: number;
        if (v > FLING) {
          target = cur < COLLAPSED ? COLLAPSED : CLOSED;
        } else if (v < -FLING) {
          target = cur > COLLAPSED ? COLLAPSED : EXPANDED;
        } else {
          const cands = [EXPANDED, COLLAPSED, CLOSED];
          target = cands[0]!;
          let best = Math.abs(cur - target);
          for (const c of cands) {
            const d = Math.abs(cur - c);
            if (d < best) {
              best = d;
              target = c;
            }
          }
        }
        if (target === CLOSED) {
          runOnJS(close)();
        } else {
          ty.value = withSpring(target, SNAP_SPRING);
          runOnJS(setSnap)(target === EXPANDED ? 'expanded' : 'collapsed');
        }
      });

    const sheetStyle = useAnimatedStyle(() => ({
      transform: [{ translateY: ty.value }],
    }));
    const backdropStyle = useAnimatedStyle(() => ({
      opacity: interpolate(ty.value, [EXPANDED, COLLAPSED], [0.4, 0], Extrapolation.CLAMP),
    }));

    if (!mounted) return null;

    const current = weather?.current;
    const info = current ? weatherCodeInfo(current.weatherCode) : null;
    const daylight = daylightLeft(weather, nowIso);
    const dim = daylight.nightSoon || daylight.nightFallen;
    const nextSpot =
      traveledM != null && spots?.length ? nextBivouacSpot(traveledM, spots) : null;
    const waterPois = pois?.filter((p) => p.kind === 'water') ?? [];
    const nextWater =
      traveledM != null && waterPois.length
        ? nextBivouacSpot(traveledM, waterPois)
        : null;
    const weatherAgeH = weather ? hoursSince(weather.fetchedAt) : 0;

    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <Animated.View
          style={[styles.backdrop, backdropStyle]}
          pointerEvents={snap === 'expanded' ? 'auto' : 'none'}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={collapse}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
        </Animated.View>

        <GestureDetector gesture={pan}>
          <Animated.View
            testID="guidance-weather-sheet"
            style={[
              styles.sheet,
              { height: H_HIGH, backgroundColor: theme.background, paddingBottom: insets.bottom },
              sheetStyle,
            ]}>
            <View style={styles.handleWrap}>
              <View style={[styles.handle, { backgroundColor: theme.contour }]} />
            </View>

            <View style={styles.header}>
              <ThemedText type="subtitle">{t('outing.panelTitle')}</ThemedText>
              <PressableScale
                onPress={close}
                haptic="selection"
                testID="guidance-weather-close"
                accessibilityLabel={t('outing.close')}
                hitSlop={10}
                style={styles.iconBtn}>
                <CloseIcon size={22} color={theme.text} />
              </PressableScale>
            </View>

            <View style={styles.content}>
              {/* Bivouac EN TÊTE : la feuille s'ouvre au snap bas et n'y montre
                  qu'une poignée de lignes. Celle qu'on vient chercher au
                  crépuscule, c'est « où je dors » — la météo et le coucher du
                  soleil la qualifient, ils ne la précèdent pas. */}
              {traveledM != null && (spots?.length ?? 0) > 0 && (
                <View
                  style={[styles.spotCard, { borderColor: theme.contour }]}
                  testID="next-bivouac-spot">
                  <View style={styles.iconRow}>
                    <TentIcon size={18} color={theme.text} />
                    {nextSpot ? (
                      <ThemedText type="small" style={styles.flex}>
                        {t('outing.nextSpot', {
                          distance: formatDistanceM(nextSpot.alongM - traveledM),
                        })}
                        {nextSpot.waterDistM != null
                          ? ` (${t('outing.nextSpotWater', { distance: formatDistanceM(nextSpot.waterDistM) })})`
                          : ''}
                      </ThemedText>
                    ) : (
                      <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
                        {t('outing.noNextSpot')}
                      </ThemedText>
                    )}
                  </View>
                  {nextWater && (
                    <View style={styles.iconRow}>
                      <WaterIcon size={18} color={theme.text} />
                      <ThemedText type="small" testID="next-water" style={styles.flex}>
                        {t('outing.nextWater', {
                          distance: formatDistanceM(nextWater.alongM - traveledM),
                        })}
                        {nextWater.potable === true
                          ? ` (${t('trail.waterPotable').toLowerCase()})`
                          : ` (${t('trail.waterUntreated').toLowerCase()})`}
                      </ThemedText>
                    </View>
                  )}
                </View>
              )}

              {current && info && (
                <View style={styles.iconRow}>
                  <Icon name={info.icon} size={20} color={theme.text} />
                  <ThemedText>
                    {Math.round(current.temperatureC)}°C · {info.label} ·{' '}
                    {Math.round(current.windSpeedKmh)} km/h
                  </ThemedText>
                </View>
              )}

              {weather?.sunset && daylight.minutes != null && (
                <View style={styles.iconRow} testID="daylight-left">
                  <SunsetIcon size={18} color={dim ? theme.blaze : theme.text} />
                  <ThemedText style={dim ? { color: theme.blaze } : undefined}>
                    {t('trail.sunset')} : {weather.sunset.slice(11, 16)}
                    {daylight.minutes > 0
                      ? ` · ${t('outing.daylight', { left: formatDurationMin(daylight.minutes) })}`
                      : ` · ${t('outing.nightFallen')}`}
                  </ThemedText>
                </View>
              )}

              {(weather?.hourly?.length ?? 0) > 0 && (
                <>
                  <WeatherChart hourly={weather!.hourly} />
                  <WeatherTimeline hourly={weather!.hourly} />
                </>
              )}

              {weatherAgeH >= 1 && (
                <ThemedText type="small" themeColor="textSecondary">
                  {t('safety.weatherAge', { hours: weatherAgeH })}
                </ThemedText>
              )}

              {/* Attribution Open-Meteo : la licence CC BY 4.0 l'impose partout
                  où la donnée est affichée, pas seulement sur le site. */}
              <ThemedText type="small" themeColor="textSecondary">
                {t('weather.attribution')}
              </ThemedText>
            </View>
          </Animated.View>
        </GestureDetector>
      </View>
    );
  }),
);

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    // fixe : scrim (voile d'overlay semi-transparent, noir dans les deux thèmes).
    backgroundColor: '#000000',
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -3 },
    elevation: 12,
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: Spacing.two,
    paddingBottom: Spacing.one,
  },
  handle: {
    width: 40,
    height: 5,
    borderRadius: 999,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.two,
  },
  iconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
  },
  iconRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  flex: {
    flex: 1,
  },
  spotCard: {
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.two,
  },
});
