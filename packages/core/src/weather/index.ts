/**
 * Fenêtres météo « quand partir » : scoring des journées de prévision et
 * heure limite de départ pour finir avant la nuit. Logique pure (zéro dép,
 * zéro fuseau : on travaille sur les heures locales fournies par l'API),
 * partagée mobile/web et réutilisée par la planification multi-jours.
 */

import type { WeatherIconName } from "../icons/index";

export interface DailyOutlook {
  date: string;
  weatherCode: number;
  temperatureMinC: number;
  temperatureMaxC: number;
  precipitationMm: number;
  precipitationProbability: number;
  windSpeedMaxKmh: number;
  sunrise: string;
  sunset: string;
}

export type DayLabel = "ideal" | "correct" | "defavorable";

export interface DayScore {
  date: string;
  /** 0 (à éviter) → 1 (idéal). */
  score: number;
  label: DayLabel;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function labelFor(score: number): DayLabel {
  if (score >= 0.7) return "ideal";
  if (score >= 0.4) return "correct";
  return "defavorable";
}

/** Note chaque journée de prévision pour la randonnée. */
export function scoreDays(days: readonly DailyOutlook[]): DayScore[] {
  return days.map((d) => {
    let score = 1;
    // Orage : rédhibitoire en montagne, quel que soit le reste.
    if (d.weatherCode >= 95) score -= 0.8;
    // Pluie : la probabilité pèse plus que la quantité attendue.
    score -= 0.4 * (clamp(d.precipitationProbability, 0, 100) / 100);
    score -= Math.min(0.3, (Math.max(0, d.precipitationMm) / 20) * 0.3);
    // Vent : pénalité progressive de 20 à 60 km/h.
    score -= 0.3 * clamp((d.windSpeedMaxKmh - 20) / 40, 0, 1);
    // Températures extrêmes (gel ou canicule).
    if (d.temperatureMaxC <= 0 || d.temperatureMaxC >= 32) score -= 0.2;
    score = clamp(score, 0, 1);
    return { date: d.date, score, label: labelFor(score) };
  });
}

/** Point horaire de prévision (miroir du bloc hourly de l'API). */
export interface HourlyPoint {
  time: string;
  temperatureC: number;
  precipitationMm: number;
  precipitationProbability: number;
  windSpeedKmh: number;
  weatherCode: number;
}

export type WeatherChangeKind = "rain" | "storm" | "strong_wind" | "clearing";

export interface WeatherChange {
  kind: WeatherChangeKind;
  time: string;
}

const isWet = (p: HourlyPoint) =>
  p.precipitationProbability >= 50 || p.precipitationMm >= 0.2;
const isStorm = (p: HourlyPoint) => p.weatherCode >= 95;
const isWindy = (p: HourlyPoint) => p.windSpeedKmh >= 40;

/**
 * Premier « changement de comportement » de la météo par rapport à l'état
 * du premier point : arrivée de la pluie, de l'orage, du vent fort, ou
 * retour au sec. Null si rien ne change sur la fenêtre. À heure égale,
 * l'orage prime sur la pluie, qui prime sur le vent.
 */
export function nextWeatherChange(
  hourly: readonly HourlyPoint[],
): WeatherChange | null {
  if (hourly.length < 2) return null;
  const first = hourly[0]!;
  const initial = { wet: isWet(first), storm: isStorm(first), windy: isWindy(first) };

  for (const p of hourly.slice(1)) {
    if (!initial.storm && isStorm(p)) return { kind: "storm", time: p.time };
    if (!initial.wet && isWet(p)) return { kind: "rain", time: p.time };
    if (!initial.windy && isWindy(p)) return { kind: "strong_wind", time: p.time };
    if (initial.wet && !isWet(p) && !isStorm(p)) return { kind: "clearing", time: p.time };
  }
  return null;
}

export interface HourlyChartConfig {
  width: number;
  height: number;
  left: number;
  right: number;
  tempTop: number;
  tempBottom: number;
  barsBottom: number;
  barMaxHeight: number;
  labelEvery: number;
}

const DEFAULT_CHART: HourlyChartConfig = {
  width: 720,
  height: 190,
  left: 34,
  right: 10,
  tempTop: 26,
  tempBottom: 118,
  barsBottom: 158,
  barMaxHeight: 32,
  labelEvery: 3,
};

export interface HourlyChartModel {
  width: number;
  height: number;
  /** Chemin SVG de la courbe de température (« M…L… »). */
  curvePath: string;
  baseline: { x1: number; y1: number; x2: number; y2: number };
  bars: { x: number; y: number; width: number; height: number }[];
  labels: { x: number; yTemp: number; hour: string; temp: number }[];
  tMin: number;
  tMax: number;
  yTMin: number;
  yTMax: number;
}

/** « 2026-07-11T15:00 » → « 15 h ». */
export function hourLabel(time: string): string {
  return `${Number(time.slice(11, 13))} h`;
}

const round1 = (v: number) => Math.round(v * 10) / 10;

/**
 * Géométrie du graphe « prochaines heures » (courbe de température +
 * barres de précipitations), partagée par les rendus SVG web et mobile.
 * Null sous deux points.
 */
export function buildHourlyChartModel(
  hourly: readonly HourlyPoint[],
  config: HourlyChartConfig = DEFAULT_CHART,
): HourlyChartModel | null {
  if (hourly.length < 2) return null;
  const c = config;
  const step = (c.width - c.left - c.right) / (hourly.length - 1);
  const x = (i: number) => c.left + i * step;

  const temps = hourly.map((p) => p.temperatureC);
  const tMin = Math.floor(Math.min(...temps));
  const tMax = Math.ceil(Math.max(...temps));
  const span = Math.max(2, tMax - tMin);
  const yTemp = (t: number) =>
    c.tempBottom - ((t - tMin) / span) * (c.tempBottom - c.tempTop);

  const curvePath = hourly
    .map(
      (p, i) =>
        `${i === 0 ? "M" : "L"}${round1(x(i))},${round1(yTemp(p.temperatureC))}`,
    )
    .join(" ");

  const maxMm = Math.max(0.5, ...hourly.map((p) => p.precipitationMm));
  const bars = hourly.flatMap((p, i) => {
    if (p.precipitationMm <= 0) return [];
    const height = (p.precipitationMm / maxMm) * c.barMaxHeight;
    return [
      {
        x: round1(x(i) - step * 0.3),
        y: round1(c.barsBottom - height),
        width: round1(step * 0.6),
        height: round1(height),
      },
    ];
  });

  const labels = hourly.flatMap((p, i) =>
    i % c.labelEvery === 0
      ? [
          {
            x: round1(x(i)),
            yTemp: round1(yTemp(p.temperatureC)),
            hour: hourLabel(p.time),
            temp: Math.round(p.temperatureC),
          },
        ]
      : [],
  );

  return {
    width: c.width,
    height: c.height,
    curvePath,
    baseline: { x1: c.left, y1: c.tempBottom, x2: c.width - c.right, y2: c.tempBottom },
    bars,
    labels,
    tMin,
    tMax,
    yTMin: round1(yTemp(tMin)),
    yTMax: round1(yTemp(tMax)),
  };
}

/**
 * Nomenclature WMO d'Open-Meteo, condensée pour l'affichage. `icon` désigne un
 * pictogramme du registre partagé (UI_ICONS) — jamais un emoji.
 */
export function weatherCodeInfo(code: number): {
  icon: WeatherIconName;
  label: string;
} {
  if (code === 0) return { icon: "soleil", label: "Ciel clair" };
  if (code <= 2) return { icon: "peu-nuageux", label: "Peu nuageux" };
  if (code === 3) return { icon: "couvert", label: "Couvert" };
  if (code <= 48) return { icon: "brouillard", label: "Brouillard" };
  if (code <= 57) return { icon: "bruine", label: "Bruine" };
  if (code <= 67) return { icon: "pluie", label: "Pluie" };
  if (code <= 77) return { icon: "neige", label: "Neige" };
  if (code <= 82) return { icon: "averses", label: "Averses" };
  if (code <= 86) return { icon: "averses-neige", label: "Averses de neige" };
  return { icon: "orage", label: "Orage" };
}

const TIME_RE = /T(\d{2}):(\d{2})/;

/**
 * Minutes de jour restantes avant le coucher du soleil — 0 s'il fait nuit
 * (après le coucher, ou avant le lever quand celui-ci est fourni).
 * Entrées « YYYY-MM-DDTHH:MM » ; `now` est passé en paramètre pour rester
 * pur et testable.
 */
export function daylightLeftMin(
  now: string,
  sunset: string,
  sunrise?: string,
): number | null {
  const n = TIME_RE.exec(now);
  const s = TIME_RE.exec(sunset);
  if (!n || !s) return null;
  const nowMin = Number(n[1]) * 60 + Number(n[2]);
  if (sunrise) {
    const r = TIME_RE.exec(sunrise);
    if (r && nowMin < Number(r[1]) * 60 + Number(r[2])) return 0;
  }
  const sunsetMin = Number(s[1]) * 60 + Number(s[2]);
  return Math.max(0, sunsetMin - nowMin);
}

/**
 * Heure limite de départ (« HH:MM ») pour boucler avant le coucher de soleil,
 * marge comprise. Null si la sortie ne tient pas dans la journée ou si les
 * entrées sont invalides.
 */
export function latestDeparture(
  durationMin: number,
  sunset: string,
  marginMin = 60,
): string | null {
  if (!Number.isFinite(durationMin) || durationMin <= 0) return null;
  const m = TIME_RE.exec(sunset);
  if (!m) return null;
  const sunsetMin = Number(m[1]) * 60 + Number(m[2]);
  const departure = sunsetMin - durationMin - marginMin;
  if (departure < 0) return null;
  const hh = String(Math.floor(departure / 60)).padStart(2, "0");
  const mm = String(departure % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}
