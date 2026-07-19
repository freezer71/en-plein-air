import { View } from 'react-native';
import Svg, { Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { buildHourlyChartModel, type HourlyPoint } from '@epa/core';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

interface Props {
  hourly: HourlyPoint[];
}

// Dimensions pensées pour l'écran mobile : 1 unité de viewBox ≈ 1 pt
// (le viewBox 720 du web, compressé sur ~390 pt, rendait le texte illisible).
const MOBILE_CHART = {
  width: 390,
  height: 170,
  left: 34,
  right: 10,
  tempTop: 24,
  tempBottom: 108,
  barsBottom: 140,
  barMaxHeight: 26,
  labelEvery: 3,
};

/**
 * Graphe des prochaines heures — même modèle géométrique que le web
 * (@epa/core buildHourlyChartModel) : courbe de température + barres de
 * précipitations, repères toutes les 3 h.
 */
export function WeatherChart({ hourly }: Props) {
  const theme = useTheme();
  const model = buildHourlyChartModel(hourly, MOBILE_CHART);
  if (!model) return null;

  // Encre du thème pour les repères/axes, rouge du balisage pour la courbe
  // de température — lisibles en clair comme en sombre (les teintes en dur
  // étaient quasi invisibles sur fond sombre).
  const ink = theme.text;
  const blaze = theme.blaze;

  return (
    // RN ne déduit pas la hauteur du viewBox (contrairement au web) :
    // l'aspectRatio du conteneur fixe la taille du Svg.
    <View testID="weather-chart" style={{ aspectRatio: model.width / model.height }}>
      <Svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${model.width} ${model.height}`}
        accessibilityLabel={t('weather.chartA11y')}>
        {/* Repères min/max de température */}
        <SvgText x={2} y={model.yTMax + 4} fontSize={11} fill={ink} opacity={0.55}>
          {`${model.tMax}°`}
        </SvgText>
        <SvgText x={2} y={model.yTMin + 4} fontSize={11} fill={ink} opacity={0.55}>
          {`${model.tMin}°`}
        </SvgText>
        <Line
          x1={model.baseline.x1}
          y1={model.baseline.y1}
          x2={model.baseline.x2}
          y2={model.baseline.y2}
          stroke={ink}
          strokeOpacity={0.15}
        />

        {/* Barres de précipitations */}
        {model.bars.map((b, i) => (
          <Rect
            key={`bar-${i}`}
            x={b.x}
            y={b.y}
            width={b.width}
            height={b.height}
            rx={1.5}
            fill="#208AEF" /* fixe : couleur sémantique météo (pluie) */
            opacity={0.75}
          />
        ))}

        {/* Courbe de température */}
        <Path
          d={model.curvePath}
          fill="none"
          stroke={blaze}
          strokeWidth={2.5}
          strokeLinejoin="round"
        />

        {/* Heures et températures toutes les 3 h */}
        {model.labels.map((l) => (
          <SvgText
            key={`temp-${l.hour}`}
            x={l.x}
            y={l.yTemp - 8}
            fontSize={11}
            fontWeight="600"
            textAnchor="middle"
            fill={blaze}>
            {`${l.temp}°`}
          </SvgText>
        ))}
        {model.labels.map((l) => (
          <SvgText
            key={`hour-${l.hour}`}
            x={l.x}
            y={model.height - 8}
            fontSize={11}
            textAnchor="middle"
            fill={ink}
            opacity={0.55}>
            {l.hour}
          </SvgText>
        ))}
      </Svg>
    </View>
  );
}
