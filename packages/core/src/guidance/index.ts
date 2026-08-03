import type { LatLng } from "../geo/index";

/** Position GPS horodatée fournie par l'appareil. */
export interface GpsFix extends LatLng {
  timestamp: number;
  /** Précision estimée en mètres (rayon 68 %). */
  accuracy: number;
  altitude?: number;
  speed?: number;
}

/** État de guidage exposé à l'interface (carte + flèche). */
export interface GuidanceState {
  /** Distance perpendiculaire au tracé, en mètres. */
  crossTrackDistance: number;
  /** Distance restante jusqu'à l'arrivée, le long du tracé, en mètres. */
  remainingDistance: number;
  /** Cap à suivre (direction du tracé en aval), en degrés [0, 360). */
  targetBearing: number;
  /** Vrai quand l'écart dépasse le seuil avec hystérésis — déclenche l'alerte. */
  offTrack: boolean;
  /** Progression le long du tracé depuis le départ, en mètres ([0, totalDistance]). */
  alongDistance: number;
}

/** Seuils d'écart au tracé, avec hystérésis pour éviter les alertes en rafale. */
export const OFF_TRACK_ENTER_M = 50;
export const OFF_TRACK_EXIT_M = 35;
export const OFF_TRACK_ENTER_DELAY_MS = 15_000;

/**
 * Facteur appliqué à la précision du fix pour élargir le seuil d'entrée en
 * alerte. Sous couvert forestier ou en fond de vallée, l'`accuracy` grimpe à
 * 50-100 m : l'écart mesuré au tracé est alors du bruit, pas une sortie de
 * sentier. Les seuils fixes ne cèdent qu'au-delà de 33 m de précision.
 */
export const OFF_TRACK_ACCURACY_FACTOR = 1.5;

// Moteur de matching position→tracé (implémenté en TDD sur des traces GPX
// réelles). Ré-exporté ici pour que `guidance/index` soit le barrel du domaine.
export * from "./track-matcher";
