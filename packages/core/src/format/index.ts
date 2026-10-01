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

/**
 * Valeur en kilomètres sans unité : « 4,9 » — pour les interpolations i18n
 * dont la chaîne porte déjà l'unité (« à {{km}} km ») et les étiquettes
 * composées (ex. bulle du profil altimétrique).
 */
export function formatKmValue(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) meters = 0;
  return (meters / 1000).toFixed(1).replace(".", ",");
}

/** Poids en kilogrammes sans unité : « 1,2 » (depuis des grammes). */
export function formatKgValue(grams: number): string {
  if (!Number.isFinite(grams) || grams < 0) grams = 0;
  return (grams / 1000).toFixed(1).replace(".", ",");
}

/** Unité d'affichage des distances du guidage. */
export type DistanceUnit = "km" | "m";

/** Garde de type pour réhydrater une unité depuis le stockage. */
export function isDistanceUnit(v: unknown): v is DistanceUnit {
  return v === "km" || v === "m";
}

/**
 * Distance dans une unité imposée — pour un affichage homogène quand
 * plusieurs distances voisines ne doivent pas mélanger m et km :
 * « m » → mètres entiers (« 9083 m ») ; « km » → une décimale à virgule
 * (« 9,1 km »), kilomètre entier à partir de 10 km comme formatDistanceM.
 */
export function formatDistanceIn(unit: DistanceUnit, meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) meters = 0;
  if (unit === "m") return `${Math.round(meters)} m`;
  const km = meters / 1000;
  // Même bascule décimale/entier que formatDistanceM, décidée sur la valeur
  // arrondie : 9 999 m devient « 10,0 » puis « 10 km » (et non « 10,0 km »).
  if (Math.round(km * 10) / 10 < 10) return `${km.toFixed(1).replace(".", ",")} km`;
  return `${Math.round(km)} km`;
}

/**
 * Heure locale « 21:15 » depuis un epoch ms (affichage ETA), 24 h,
 * zéro-paddée. Volontairement en heure LOCALE de l'appareil (pas UTC) :
 * l'ETA affichée doit correspondre à l'heure que le randonneur lira sur sa
 * montre. « --:-- » si l'epoch n'est pas fini (ETA indisponible).
 */
export function formatTimeOfDay(epochMs: number): string {
  if (!Number.isFinite(epochMs)) return "--:--";
  const d = new Date(epochMs);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

/** Distance lisible : « 45 m », « 1,2 km », « 231 km ». */
export function formatDistanceM(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) meters = 0;
  // Bascule m/km décidée sur la valeur AFFICHÉE (arrondie), pour rester
  // cohérent aux bornes : 999,5 m s'arrondit à 1 000 m → « 1,0 km » comme
  // 1 000 m (et non « 1000 m »).
  if (Math.round(meters) < 1000) return `${Math.round(meters)} m`;
  const km = meters / 1000;
  // Bascule décimale/entier décidée sur le km arrondi à une décimale : 9 999 m
  // devient « 10,0 » puis « 10 km » comme 10 000 m (et non « 10,0 km »).
  if (Math.round(km * 10) / 10 < 10) return `${km.toFixed(1).replace(".", ",")} km`;
  return `${Math.round(km)} km`;
}

/** Mots de liaison que les noms OSM capitalisent parfois (« Tour Du Mont Blanc »). */
const TRAIL_NAME_LINKERS = new Set([
  "À", "Au", "Aux", "D'", "De", "Des", "Du", "En", "Et", "L'", "La", "Le",
  "Les", "Par", "Sur",
]);

/**
 * Nom de sentier affichable : tirets bas remplacés par des espaces, mots de
 * liaison remis en minuscules hors premier mot (« Lac D'Anterne Par Le Col » →
 * « Lac d'Anterne par le Col »). Les sigles en capitales restent intacts.
 */
export function formatTrailName(name: string): string {
  const words = name.replace(/_/g, " ").replace(/\s+/g, " ").trim().split(" ");
  return words
    .map((word, i) => {
      if (i === 0) return word;
      if (TRAIL_NAME_LINKERS.has(word)) return word.toLowerCase();
      // Élision collée au mot suivant : « D'Anterne » → « d'Anterne ».
      const elided = /^([DL])(['’].+)$/.exec(word);
      if (elided) return `${elided[1]!.toLowerCase()}${elided[2]}`;
      return word;
    })
    .join(" ");
}

/**
 * Complément « de + commune » accordé : « de Chamonix », « d'Orbey »,
 * « du Syndicat », « des Houches ». Pas d'élision devant h (souvent aspiré).
 */
export function formatPlaceFrom(place: string): string {
  if (place.startsWith("Le ")) return `du ${place.slice(3)}`;
  if (place.startsWith("Les ")) return `des ${place.slice(4)}`;
  if (/^[AEIOUYÀÂÉÈÊËÎÏÔÛÜ]/i.test(place)) return `d'${place}`;
  return `de ${place}`;
}
