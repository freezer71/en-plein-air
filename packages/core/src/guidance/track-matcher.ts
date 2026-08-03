import {
  bearing,
  haversineDistance,
  projectOnSegment,
  toLocalXY,
  type LatLng,
  type LocalXY,
} from "../geo/index";
import {
  OFF_TRACK_ACCURACY_FACTOR,
  OFF_TRACK_ENTER_DELAY_MS,
  OFF_TRACK_ENTER_M,
  OFF_TRACK_EXIT_M,
  type GpsFix,
  type GuidanceState,
} from "./index";

/** Distance de visée en aval pour le cap de la flèche (anticipe les virages). */
const LOOKAHEAD_M = 20;

/**
 * Pénalité de discontinuité (par mètre d'écart de progression le long du
 * tracé). Elle empêche le matching de sauter sur une branche voisine dans
 * les lacets : un candidat plus proche géométriquement mais très éloigné en
 * progression coûte plus cher qu'un candidat cohérent avec la position
 * précédente.
 */
const CONTINUITY_PENALTY_PER_M = 0.05;

/**
 * Facteur d'accuracy du seuil de sortie : le facteur d'entrée réduit dans le
 * même rapport que les constantes historiques (35 / 50, soit 1,5 × 0,7), pour
 * conserver une bande d'hystérésis de 30 % quelle que soit la précision.
 */
const OFF_TRACK_EXIT_ACCURACY_FACTOR = 1.05;

/**
 * TrackMatcher projette chaque position GPS sur le tracé à suivre et produit
 * l'état de guidage : écart au tracé, distance restante, cap de la flèche,
 * alerte d'écart avec hystérésis spatiale (50 m / 35 m, élargie quand la
 * précision du GPS se dégrade) et temporelle (15 s).
 *
 * L'instance est à conserver pendant toute la sortie : elle mémorise la
 * progression pour rester continue dans les lacets.
 */
export class TrackMatcher {
  private readonly points: LatLng[];
  private readonly local: LocalXY[];
  /** Distance cumulée (m) du départ jusqu'à chaque point du tracé. */
  private readonly cumulative: number[];
  readonly totalDistance: number;

  private lastAlong: number | null = null;
  private offTrack = false;
  private exceededSince: number | null = null;

  constructor(track: LatLng[]) {
    if (track.length < 2) {
      throw new Error("un tracé doit contenir au moins deux points");
    }
    this.points = track;
    const origin = track[0]!;
    this.local = track.map((p) => toLocalXY(origin, p));
    this.cumulative = [0];
    for (let i = 1; i < track.length; i++) {
      this.cumulative.push(
        this.cumulative[i - 1]! + haversineDistance(track[i - 1]!, track[i]!),
      );
    }
    this.totalDistance = this.cumulative[this.cumulative.length - 1]!;
  }

  update(fix: GpsFix): GuidanceState {
    const p = toLocalXY(this.points[0]!, fix);

    // Meilleur segment : distance géométrique + pénalité de discontinuité.
    let bestCost = Infinity;
    let bestDistance = Infinity;
    let bestAlong = 0;
    for (let i = 0; i < this.local.length - 1; i++) {
      const proj = projectOnSegment(p, this.local[i]!, this.local[i + 1]!);
      const along =
        this.cumulative[i]! +
        proj.t * (this.cumulative[i + 1]! - this.cumulative[i]!);
      const penalty =
        this.lastAlong === null
          ? 0
          : CONTINUITY_PENALTY_PER_M * Math.abs(along - this.lastAlong);
      const cost = proj.distance + penalty;
      if (cost < bestCost) {
        bestCost = cost;
        bestDistance = proj.distance;
        bestAlong = along;
      }
    }
    this.lastAlong = bestAlong;

    return {
      crossTrackDistance: bestDistance,
      remainingDistance: this.totalDistance - bestAlong,
      targetBearing: this.bearingAt(bestAlong),
      offTrack: this.updateOffTrack(bestDistance, fix.timestamp, fix.accuracy),
      alongDistance: bestAlong,
    };
  }

  /** Cap vers un point de visée LOOKAHEAD_M en aval de la progression. */
  private bearingAt(along: number): number {
    let from = along;
    let to = Math.min(this.totalDistance, along + LOOKAHEAD_M);
    if (to - from < 0.5) {
      // Fin de tracé : viser l'arrivée depuis un peu en amont.
      from = Math.max(0, this.totalDistance - LOOKAHEAD_M);
      to = this.totalDistance;
    }
    return bearing(this.latLngAtAlong(from), this.latLngAtAlong(to));
  }

  /**
   * Hystérésis à seuils adaptés à la précision : > 50 m (ou 1,5 × accuracy)
   * pendant 15 s pour entrer, < 35 m (ou 1,05 × accuracy) pour sortir.
   *
   * Les seuils sont recalculés à chaque fix : dès que la précision se
   * rétablit, l'exigence revient aux constantes historiques (inchangées
   * jusqu'à 33 m d'accuracy).
   */
  private updateOffTrack(
    distance: number,
    timestamp: number,
    accuracy: number,
  ): boolean {
    // Une accuracy absurde (non finie, nulle ou négative) est traitée comme
    // nulle : les seuils retombent sur leurs constantes plutôt que de partir
    // en NaN, qui ferait taire l'alerte en silence.
    const marge = Number.isFinite(accuracy) && accuracy > 0 ? accuracy : 0;
    const enterM = Math.max(OFF_TRACK_ENTER_M, OFF_TRACK_ACCURACY_FACTOR * marge);
    const exitM = Math.max(OFF_TRACK_EXIT_M, OFF_TRACK_EXIT_ACCURACY_FACTOR * marge);

    if (this.offTrack) {
      if (distance < exitM) {
        this.offTrack = false;
        this.exceededSince = null;
      }
      return this.offTrack;
    }
    if (distance > enterM) {
      if (this.exceededSince === null) {
        this.exceededSince = timestamp;
      } else if (timestamp - this.exceededSince >= OFF_TRACK_ENTER_DELAY_MS) {
        this.offTrack = true;
      }
    } else {
      this.exceededSince = null;
    }
    return this.offTrack;
  }

  /** Point du tracé à une progression donnée (interpolation linéaire). */
  private latLngAtAlong(along: number): LatLng {
    if (along <= 0) return this.points[0]!;
    if (along >= this.totalDistance) return this.points[this.points.length - 1]!;
    let i = 0;
    while (this.cumulative[i + 1]! < along) i++;
    const segLen = this.cumulative[i + 1]! - this.cumulative[i]!;
    const t = segLen === 0 ? 0 : (along - this.cumulative[i]!) / segLen;
    const a = this.points[i]!;
    const b = this.points[i + 1]!;
    return { lat: a.lat + t * (b.lat - a.lat), lng: a.lng + t * (b.lng - a.lng) };
  }
}
