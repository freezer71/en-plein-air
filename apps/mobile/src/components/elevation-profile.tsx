import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path, Text as SvgText } from 'react-native-svg';

import { elevationAtM, formatKmValue, pointAtDistanceM, type LatLng } from '@epa/core';
import { Fonts, Radii, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

/** Point remonté pendant le scrub, pour surligner la carte. */
export interface ScrubPoint {
  lat: number;
  lng: number;
  distanceM: number;
  elevationM: number;
}

interface Props {
  /** Profil [distance cumulée (m), altitude (m)] — typiquement ~100 points. */
  profile: readonly (readonly [number, number])[];
  /** Tracé carto, pour remonter lat/lng à la distance scrubée. */
  line: readonly LatLng[];
  /** Position scrubée (ou null au relâchement). */
  onScrub?: (point: ScrubPoint | null) => void;
}

const HEIGHT = 120;
const PAD_TOP = 12;
const PAD_BOTTOM = 8;
const PAD_X = 6;
const BUBBLE_HALF = 56;

/**
 * Profil altimétrique interactif — même facture SVG que weather-chart : aire
 * remplie (papier crème / sombre selon le thème), ligne de crête au rouge du
 * balisage, repères d'altitude min/max discrets. Un geste Pan horizontal
 * (activeOffsetX ±10 pour ne pas voler le scroll vertical) fait glisser une
 * bulle « {km} · {alt} m » et remonte le point survolé via `onScrub`.
 */
export function ElevationProfile({ profile, line, onScrub }: Props) {
  const theme = useTheme();
  const [w, setW] = useState(0);
  const [label, setLabel] = useState<{ km: string; alt: number } | null>(null);

  const scrubX = useSharedValue(0);
  const active = useSharedValue(0);

  const model = useMemo(() => buildModel(profile, w), [profile, w]);

  const emitScrub = useCallback(
    (px: number) => {
      if (!model || model.totalM <= 0) return;
      const usable = w - PAD_X * 2;
      const clampedX = Math.max(PAD_X, Math.min(w - PAD_X, px));
      const frac = usable > 0 ? (clampedX - PAD_X) / usable : 0;
      const distanceM = frac * model.totalM;
      const elevationM = Math.round(elevationAtM(profile, distanceM) ?? model.minAlt);
      const point = pointAtDistanceM(line, distanceM);
      setLabel({ km: formatKmValue(distanceM), alt: elevationM });
      if (point) onScrub?.({ lat: point.lat, lng: point.lng, distanceM, elevationM });
    },
    [model, w, profile, line, onScrub],
  );

  const emitEnd = useCallback(() => {
    setLabel(null);
    onScrub?.(null);
  }, [onScrub]);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-10, 10])
        .onStart((e) => {
          'worklet';
          active.value = withTiming(1, { duration: 80 });
          scrubX.value = Math.max(PAD_X, Math.min(w - PAD_X, e.x));
          runOnJS(emitScrub)(e.x);
        })
        .onUpdate((e) => {
          'worklet';
          scrubX.value = Math.max(PAD_X, Math.min(w - PAD_X, e.x));
          runOnJS(emitScrub)(e.x);
        })
        .onFinalize(() => {
          'worklet';
          active.value = withTiming(0, { duration: 150 });
          runOnJS(emitEnd)();
        }),
    [emitScrub, emitEnd, w, scrubX, active],
  );

  const cursorStyle = useAnimatedStyle(() => ({
    opacity: active.value,
    transform: [{ translateX: scrubX.value }],
  }));

  const bubbleStyle = useAnimatedStyle(() => {
    const clamped = Math.max(BUBBLE_HALF, Math.min(Math.max(w, BUBBLE_HALF * 2) - BUBBLE_HALF, scrubX.value));
    return { opacity: active.value, transform: [{ translateX: clamped - BUBBLE_HALF }] };
  });

  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);

  const a11yLabel =
    model != null
      ? t('trail.elevationProfileLabel', { min: model.minAlt, max: model.maxAlt })
      : t('trail.elevationProfileLabel', { min: 0, max: 0 });

  return (
    <GestureHandlerRootView
      style={styles.root}
      testID="elevation-profile"
      accessible
      accessibilityLabel={a11yLabel}>
      <GestureDetector gesture={pan}>
        <View style={styles.plot} onLayout={onLayout}>
          {model != null && w > 0 && (
            <Svg width={w} height={HEIGHT} viewBox={`0 0 ${w} ${HEIGHT}`}>
              <Path d={model.areaPath} fill={theme.background} fillOpacity={0.9} />
              <Path
                d={model.linePath}
                fill="none"
                stroke={theme.blaze}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <SvgText x={PAD_X} y={PAD_TOP + 2} fontSize={10} fill={theme.textSecondary} opacity={0.7}>
                {`${model.maxAlt} m`}
              </SvgText>
              <SvgText
                x={PAD_X}
                y={HEIGHT - PAD_BOTTOM}
                fontSize={10}
                fill={theme.textSecondary}
                opacity={0.7}>
                {`${model.minAlt} m`}
              </SvgText>
            </Svg>
          )}

          {/* Curseur vertical + bulle flottante pendant le scrub. */}
          <Animated.View
            pointerEvents="none"
            style={[styles.cursor, { backgroundColor: theme.blaze }, cursorStyle]}
          />
          <Animated.View
            pointerEvents="none"
            style={[
              styles.bubble,
              { backgroundColor: theme.text, borderColor: theme.contour },
              bubbleStyle,
            ]}>
            <Text style={[styles.bubbleText, { color: theme.background }]} numberOfLines={1}>
              {label ? `${label.km} km · ${label.alt} m` : ''}
            </Text>
          </Animated.View>
        </View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

interface Model {
  linePath: string;
  areaPath: string;
  minAlt: number;
  maxAlt: number;
  totalM: number;
}

/** Construit les chemins SVG à partir du profil et de la largeur mesurée. */
function buildModel(profile: readonly (readonly [number, number])[], w: number): Model | null {
  if (profile.length < 2 || w <= 0) return null;
  const totalM = profile[profile.length - 1]![0];
  if (totalM <= 0) return null;

  let minAlt = Infinity;
  let maxAlt = -Infinity;
  for (const p of profile) {
    minAlt = Math.min(minAlt, p[1]);
    maxAlt = Math.max(maxAlt, p[1]);
  }
  const span = maxAlt - minAlt || 1;
  const usable = w - PAD_X * 2;
  const plotH = HEIGHT - PAD_TOP - PAD_BOTTOM;
  const baseline = HEIGHT - PAD_BOTTOM;

  const x = (d: number) => PAD_X + (d / totalM) * usable;
  const y = (alt: number) => PAD_TOP + (1 - (alt - minAlt) / span) * plotH;

  let linePath = '';
  for (let i = 0; i < profile.length; i++) {
    const p = profile[i]!;
    linePath += `${i === 0 ? 'M' : 'L'}${x(p[0]).toFixed(2)} ${y(p[1]).toFixed(2)} `;
  }
  const firstX = x(profile[0]![0]).toFixed(2);
  const lastX = x(profile[profile.length - 1]![0]).toFixed(2);
  const areaPath = `${linePath}L${lastX} ${baseline} L${firstX} ${baseline} Z`;

  return {
    linePath: linePath.trim(),
    areaPath,
    minAlt: Math.round(minAlt),
    maxAlt: Math.round(maxAlt),
    totalM,
  };
}

const styles = StyleSheet.create({
  root: {
    height: HEIGHT,
  },
  plot: {
    height: HEIGHT,
    justifyContent: 'flex-start',
  },
  cursor: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 1.5,
    height: HEIGHT,
    opacity: 0,
  },
  bubble: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: BUBBLE_HALF * 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radii.field,
    paddingVertical: 4,
    paddingHorizontal: Spacing.two,
    alignItems: 'center',
    opacity: 0,
  },
  bubbleText: {
    fontFamily: Fonts.sansSemiBold,
    fontSize: 12,
  },
});
