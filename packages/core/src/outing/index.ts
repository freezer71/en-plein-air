import { bearing, haversineDistance, type LatLng } from "../geo";

/**
 * Chrono de sortie avec pause. Le temps écoulé n'est jamais « compté » par
 * un intervalle : il se calcule depuis des horodatages absolus, ce qui le
 * rend insensible aux fermetures de l'app (tué en marche → le temps réel de
 * la sortie continue de courir ; tué en pause → reste gelé).
 */
export interface OutingTimer {
  /** Temps actif cumulé avant la dernière reprise, en millisecondes. */
  accumulatedMs: number;
  /** Horodatage (epoch ms) de la dernière reprise — null si en pause. */
  resumedAt: number | null;
}

export function startTimer(nowMs: number): OutingTimer {
  return { accumulatedMs: 0, resumedAt: nowMs };
}

export function isPaused(timer: OutingTimer): boolean {
  return timer.resumedAt === null;
}

export function elapsedMs(timer: OutingTimer, nowMs: number): number {
  if (timer.resumedAt === null) return timer.accumulatedMs;
  return timer.accumulatedMs + Math.max(0, nowMs - timer.resumedAt);
}

export function pauseTimer(timer: OutingTimer, nowMs: number): OutingTimer {
  if (timer.resumedAt === null) return timer;
  return { accumulatedMs: elapsedMs(timer, nowMs), resumedAt: null };
}

export function resumeTimer(timer: OutingTimer, nowMs: number): OutingTimer {
  if (timer.resumedAt !== null) return timer;
  return { accumulatedMs: timer.accumulatedMs, resumedAt: nowMs };
}

/**
 * Marqueur éphémère posé pendant la sortie (« j'ai posé ma tente ici »,
 * « mes amis sont là ») — vit en local avec le chrono, jamais sur l'API :
 * il doit fonctionner sans réseau et meurt avec la sortie.
 */
export interface OutingMarker {
  id: string;
  kind: "tente" | "amis" | "vue" | "autre";
  name: string;
  lat: number;
  lng: number;
  createdAt: number;
}

/** Distance (m) et cap initial (°) de la position courante vers le marqueur. */
export function markerDistanceBearing(
  fix: LatLng,
  marker: Pick<OutingMarker, "lat" | "lng">,
): { distanceM: number; bearingDeg: number } {
  const target = { lat: marker.lat, lng: marker.lng };
  return {
    distanceM: haversineDistance(fix, target),
    bearingDeg: bearing(fix, target),
  };
}
