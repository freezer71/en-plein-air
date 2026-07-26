"use client";

import {
  buildHourlyChartModel,
  defaultEntitlements,
  hasFeature,
  hourLabel,
  latestDeparture,
  nextWeatherChange,
  scoreDays,
  weatherCodeInfo,
  type DailyOutlook,
  type DayLabel,
  type HourlyPoint,
} from "@epa/core";
import { useEffect, useState } from "react";

import { Icon, StarIcon } from "@/components/icons";
import { t } from "@/lib/i18n";
import { api } from "@/lib/web-session";

// Couleurs de score : vert = allez-y, ambre = correct, rouge balisage = à éviter.
const SCORE_COLORS: Record<DayLabel, string> = {
  ideal: "var(--success)",
  correct: "var(--warning)",
  defavorable: "var(--blaze)",
};

const SCORE_LABELS: Record<DayLabel, string> = {
  ideal: "Idéal",
  correct: "Correct",
  defavorable: "Défavorable",
};

const weekdayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "short" });

function dayLabel(date: string): string {
  const d = new Date(`${date}T12:00`);
  return `${weekdayFormat.format(d)} ${d.getDate()}`;
}

interface Props {
  lat: number;
  lng: number;
  elevation?: number;
  durationEstMin?: number | null;
}

/**
 * Fenêtres météo « quand partir » : les 7 prochains jours notés pour la
 * randonnée (météo corrigée d'altitude au milieu du tracé), meilleur jour
 * mis en avant, heure limite de départ pour boucler avant la nuit.
 * Gating par le flag `weather_windows` (accordé à tous en V1).
 */
export function WeatherWindows({ lat, lng, elevation, durationEstMin }: Props) {
  const [daily, setDaily] = useState<DailyOutlook[] | null>(null);
  const [hourly, setHourly] = useState<HourlyPoint[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .GET("/weather", {
        params: {
          query: { lat, lng, ...(elevation != null ? { elevation } : {}) },
        },
      })
      .then((res) => {
        if (cancelled || !res.data) return;
        if (res.data.daily?.length) setDaily(res.data.daily);
        setHourly(res.data.hourly ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [lat, lng, elevation]);

  if (!hasFeature(defaultEntitlements(), "weather_windows") || !daily) {
    return null;
  }

  const scores = scoreDays(daily);
  const best = scores.reduce((a, b) => (b.score > a.score ? b : a));
  const index = Math.min(selectedIndex, daily.length - 1);
  const selected = daily[index];
  const selectedScore = scores[index];
  const selectedDayWord = index === 0 ? "aujourd'hui" : dayLabel(selected.date);
  const departure =
    durationEstMin != null && selected.sunset
      ? latestDeparture(durationEstMin, selected.sunset)
      : null;
  const info = weatherCodeInfo(selected.weatherCode);

  return (
    <>
      {hourly.length > 1 && <HourlyOutlook hourly={hourly} />}
    <section
      className="mt-10 rounded-2xl border border-contour bg-paper-raised p-6"
      data-testid="weather-windows">
      <h2 className="font-display text-lg font-semibold">Quand partir</h2>

      <div className="mt-3 flex flex-wrap gap-2">
        {scores.map((s, i) => {
          const color = SCORE_COLORS[s.label];
          const isSelected = i === index;
          const isBest = s.date === best.date;
          return (
            <button
              key={s.date}
              type="button"
              onClick={() => setSelectedIndex(i)}
              aria-pressed={isSelected}
              data-testid={`weather-day-${i}`}
              title={SCORE_LABELS[s.label]}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1 text-sm font-semibold transition-transform hover:scale-105"
              style={
                isSelected
                  ? {
                      backgroundColor: color,
                      borderColor: color,
                      color: "#fff" /* fixe : texte blanc sur pastille colorée */,
                    }
                  : {
                      backgroundColor: `color-mix(in srgb, ${color} 13%, transparent)`,
                      borderColor: color,
                      color,
                    }
              }>
              {isBest && <StarIcon size={11} />}
              {dayLabel(s.date)}
            </button>
          );
        })}
      </div>

      {/* Détail du jour sélectionné. */}
      <div
        className="mt-4 border-t border-contour pt-3"
        data-testid="weather-day-detail">
        <p className="flex flex-wrap items-center gap-x-1.5 text-sm">
          <Icon name={info.icon} size={16} />
          <span>
            {info.label} · {Math.round(selected.temperatureMinC)}° /{" "}
            {Math.round(selected.temperatureMaxC)}° ·{" "}
            {t("trail.rainChance", {
              percent: selected.precipitationProbability,
            })}{" "}
            · vent {Math.round(selected.windSpeedMaxKmh)} km/h
            {selected.sunset ? ` · coucher ${selected.sunset.slice(11, 16)}` : ""}
          </span>
        </p>
        <p className="mt-1 text-sm text-ink-soft">
          {SCORE_LABELS[selectedScore.label]}
          {best.date === selected.date
            ? ` — meilleur jour de la semaine`
            : ` — meilleur jour : ${dayLabel(best.date)}`}
        </p>
        {durationEstMin != null && (
          <p className="mt-1 text-sm text-ink-soft">
            {departure
              ? `${capitalize(selectedDayWord)} : départ avant ${departure} pour finir de jour.`
              : `${capitalize(selectedDayWord)} : trop long pour finir de jour.`}
          </p>
        )}
        {/* Attribution imposée par la licence CC BY 4.0 d'Open-Meteo. */}
        <p className="mt-3 text-xs text-ink-soft">
          Données météo Open-Meteo.com · Météo-France (AROME/ARPEGE) — CC BY 4.0
        </p>
      </div>
    </section>
    </>
  );
}

const CHANGE_SENTENCES: Record<string, (time: string) => string> = {
  rain: (time) => `Pluie attendue vers ${time}.`,
  storm: (time) => `Orage attendu vers ${time}.`,
  strong_wind: (time) => `Vent fort attendu vers ${time}.`,
  clearing: (time) => `Accalmie attendue vers ${time}.`,
};

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Graphe des prochaines heures (SVG maison, comme le profil altimétrique) :
 * courbe de température + barres de précipitations, repères toutes les 3 h.
 */
function HourlyOutlook({ hourly }: { hourly: HourlyPoint[] }) {
  const change = nextWeatherChange(hourly);
  // Géométrie partagée avec le graphe mobile (@epa/core).
  const model = buildHourlyChartModel(hourly);
  if (!model) return null;

  return (
    <section
      className="mt-10 rounded-2xl border border-contour bg-paper-raised p-6"
      data-testid="weather-hourly">
      <h2 className="font-display text-lg font-semibold">Prochaines heures</h2>
      <p className="mt-1 text-sm text-ink-soft">
        {change
          ? CHANGE_SENTENCES[change.kind]?.(hourLabel(change.time))
          : "Pas de changement notable sur 24 h."}
      </p>

      <svg
        viewBox={`0 0 ${model.width} ${model.height}`}
        className="mt-4 h-auto w-full"
        role="img"
        aria-label="Évolution des températures et des précipitations sur les prochaines heures">
        {/* Repères min/max de température */}
        <text x="2" y={model.yTMax + 4} fontSize="11" fill="currentColor" opacity="0.55">
          {model.tMax}°
        </text>
        <text x="2" y={model.yTMin + 4} fontSize="11" fill="currentColor" opacity="0.55">
          {model.tMin}°
        </text>
        <line
          x1={model.baseline.x1} y1={model.baseline.y1}
          x2={model.baseline.x2} y2={model.baseline.y2}
          stroke="currentColor" strokeOpacity="0.15"
        />

        {/* Barres de précipitations */}
        {model.bars.map((b, i) => (
          <rect
            key={`rain-${i}`}
            x={b.x} y={b.y} width={b.width} height={b.height}
            rx="1.5" className="fill-info" opacity="0.75"
          />
        ))}

        {/* Courbe de température */}
        <path
          d={model.curvePath}
          fill="none" className="stroke-blaze" strokeWidth="2.5" strokeLinejoin="round"
        />

        {/* Heures et températures toutes les 3 h */}
        {model.labels.map((l) => (
          <g key={`label-${l.hour}`}>
            <text
              x={l.x} y={l.yTemp - 8}
              fontSize="11" fontWeight="600" textAnchor="middle" className="fill-blaze">
              {l.temp}°
            </text>
            <text
              x={l.x} y={model.height - 8}
              fontSize="11" textAnchor="middle" fill="currentColor" opacity="0.55">
              {l.hour}
            </text>
          </g>
        ))}
      </svg>
    </section>
  );
}
