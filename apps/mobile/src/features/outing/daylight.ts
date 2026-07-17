import { daylightLeftMin } from '@epa/core';

import type { Forecast } from '@/features/trails/api';

/** Synthèse « jour restant » dérivée de la météo (coucher/lever du soleil). */
export interface DaylightInfo {
  /** Minutes de jour restantes (null si la météo n'a pas de coucher). */
  minutes: number | null;
  /** Vrai quand il reste moins d'une heure de jour (mais pas encore nuit). */
  nightSoon: boolean;
  /** Vrai quand la nuit est tombée. */
  nightFallen: boolean;
}

/** Heure locale au format « YYYY-MM-DDTHH:MM » (injectable pour les tests). */
export function localNowIso(now: Date = new Date()): string {
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

/**
 * Calcule le jour restant avant le coucher du soleil à partir de la météo.
 * Helper partagé entre le bandeau « la nuit approche » de l'écran de guidage
 * et le détail de la sheet « Météo & bivouac ».
 */
export function daylightLeft(
  weather: Forecast | null | undefined,
  now: string = localNowIso(),
): DaylightInfo {
  const minutes = weather?.sunset
    ? daylightLeftMin(now, weather.sunset, weather.sunrise)
    : null;
  return {
    minutes,
    nightSoon: minutes != null && minutes > 0 && minutes < 60,
    nightFallen: minutes === 0,
  };
}
