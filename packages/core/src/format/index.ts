/**
 * Formatage des grandeurs affichées (conventions françaises).
 * Logique pure, partagée mobile/web.
 */

/** Chrono lisible : « 12:05 » (m:ss), « 1:23:45 » (h:mm:ss). */
export function formatClock(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) ms = 0;
  const totalSec = Math.floor(ms / 1000);
  const s = totalSec % 60;
  const m = Math.floor(totalSec / 60) % 60;
  const h = Math.floor(totalSec / 3600);
  const ss = String(s).padStart(2, "0");
  if (h === 0) return `${m}:${ss}`;
  return `${h}:${String(m).padStart(2, "0")}:${ss}`;
}

/** Durée lisible : « 45 min », « 2 h 05 ». */
export function formatDurationMin(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes < 0) minutes = 0;
  minutes = Math.round(minutes);
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h} h ${String(m).padStart(2, "0")}`;
}

/** Distance lisible : « 45 m », « 1,2 km », « 231 km ». */
export function formatDistanceM(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) meters = 0;
  if (meters < 1000) return `${Math.round(meters)} m`;
  const km = meters / 1000;
  if (km < 10) return `${km.toFixed(1).replace(".", ",")} km`;
  return `${Math.round(km)} km`;
}
