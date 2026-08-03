import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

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
  /** Abscisse (m, espace du profil) du curseur permanent de position ; null/absent : masqué. */
  positionM?: number | null;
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
export function ElevationProfile({ profile, line, onScrub, positionM }: Props) {
  const theme = useTheme();
  const [w, setW] = useState(0);
  const [label, setLabel] = useState<{ km: string; alt: number } | null>(null);

  const scrubX = useSharedValue(0);
  const active = useSharedValue(0);

  const model = useMemo(() => buildModel(profile, w), [profile, w]);

  // Curseur permanent de position (tâche guidage) : point statique posé sur
  // la ligne de crête via la MÊME transformée x/y que buildModel, pour tomber
  // exactement sur la courbe malgré l'arrondi de minAlt/maxAlt exposés.
  // `model != null` garantit `profile.length >= 2`, donc `elevationAtM` ne
  // renvoie jamais null ici ; la garde n'est qu'une satisfaction de type.
  const positionCursor = useMemo(() => {
    if (model == null || w <= 0 || positionM == null) return null;
    const clampedM = Math.max(0, Math.min(model.totalM, positionM));
    const alt = elevationAtM(profile, clampedM);
    if (alt == null) return null;
    return { x: model.x(clampedM), y: model.y(alt) };
  }, [model, positionM, profile]);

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

  // Geste construit à chaque rendu, sans useMemo : muter une shared value
  // dans un callback mémoïsé est rejeté par React Compiler (même pattern que
  // la sheet météo).
  const pan = Gesture.Pan()
    .activeOffsetX([-10, 10])
    .onStart((e) => {
      active.value = withTiming(1, { duration: 80 });
      scrubX.value = Math.max(PAD_X, Math.min(w - PAD_X, e.x));
      runOnJS(emitScrub)(e.x);
    })
    .onUpdate((e) => {
      scrubX.value = Math.max(PAD_X, Math.min(w - PAD_X, e.x));
      runOnJS(emitScrub)(e.x);
    })
    .onFinalize(() => {
      active.value = withTiming(0, { duration: 150 });
      runOnJS(emitEnd)();
    });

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
              {positionCursor != null && (
                <>
                  <Line
                    x1={positionCursor.x}
                    y1={PAD_TOP}
                    x2={positionCursor.x}
                    y2={HEIGHT - PAD_BOTTOM}
                    stroke={theme.text}
                    strokeWidth={1}
                    strokeOpacity={0.35}
                    strokeDasharray="2 3"
                  />
                  <Circle
                    cx={positionCursor.x}
                    cy={positionCursor.y}
                    r={4}
                    fill={theme.blaze}
                    stroke={theme.background}
                    strokeWidth={1.5}
                  />
                </>
              )}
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
  /** Altitudes arrondies, pour l'affichage des repères min/max uniquement. */
  minAlt: number;
  maxAlt: number;
  totalM: number;
  /** Distance cumulée (m) → abscisse SVG — transformée exacte du tracé. */
  x: (d: number) => number;
  /** Altitude (m, non arrondie) → ordonnée SVG — transformée exacte du tracé. */
  y: (alt: number) => number;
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
    x,
    y,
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
