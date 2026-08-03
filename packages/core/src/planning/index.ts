import { elevationAtM } from "../geo";
import type { ElevationProfile } from "../elevation/index";

/** Étape journalière d'un trip multi-jours, dérivée des coupures. */
export interface PlanStage<T extends { alongM: number } = { alongM: number }> {
  dayIndex: number;
  startM: number;
  endM: number;
  distanceM: number;
  ascentM: number;
  descentM: number;
  durationMin: number;
  /** Spot bivouac de fin d'étape (null : arrivée, ou coupure hors spot). */
  endSpot: T | null;
}

/**
 * Premier spot de bivouac strictement devant la position (distance parcourue
 * le long du tracé) — les spots ne sont pas supposés triés.
 */
export function nextBivouacSpot<T extends { alongM: number }>(
  traveledM: number,
  spots: readonly T[],
): T | null {
  let next: T | null = null;
  for (const spot of spots) {
    if (spot.alongM > traveledM && (next === null || spot.alongM < next.alongM)) {
      next = spot;
    }
  }
  return next;
}

/** Durée DIN 33466 en minutes, non arrondie (usage interne : équilibrage). */
function dinMinutes(lengthM: number, ascentM: number, descentM: number): number {
  const horizontal = lengthM / 4000; // heures, 4 km/h à plat
  const vertical = ascentM / 300 + descentM / 500;
  const total = Math.max(horizontal, vertical) + Math.min(horizontal, vertical) / 2;
  return total * 60;
}

/**
 * Durée DIN 33466 en minutes, NON arrondie — calibrage de l'ETA.
 *
 * Alias public de `dinMinutes` : l'ETA (module `eta`) a besoin de comparer
 * une durée DIN à un temps de marche réel sans que l'arrondi minute de
 * `durationDIN33466` n'introduise un biais systématique sur des tronçons
 * courts (ex. quelques dizaines de mètres, où ±0,5 min pèse lourd dans un
 * ratio).
 */
export function dinDurationMinExact(
  lengthM: number,
  ascentM: number,
  descentM: number,
): number {
  return dinMinutes(lengthM, ascentM, descentM);
}

/**
 * Durée de marche estimée en minutes (norme DIN 33466 / clubs alpins) —
 * miroir TS de seed.DurationDIN33466 du backend Go.
 */
export function durationDIN33466(
  lengthM: number,
  ascentM: number,
  descentM: number,
): number {
  return Math.round(dinMinutes(lengthM, ascentM, descentM));
}

/**
 * D+/D- entre deux abscisses du profil, bornes interpolées, avec la même
 * hystérésis que le backend (une variation n'est comptée que passé le seuil
 * depuis le dernier extrême retenu — le bruit MNT gonfle le D+ sinon).
 */
export function segmentStats(
  profile: ElevationProfile,
  startM: number,
  endM: number,
  hysteresisM = 10,
): { ascentM: number; descentM: number } {
  if (profile.length === 0 || endM <= startM) return { ascentM: 0, descentM: 0 };
  const elevations: number[] = [elevationAtM(profile, startM)!];
  for (const [d, alt] of profile) {
    if (d > startM && d < endM) elevations.push(alt);
  }
  elevations.push(elevationAtM(profile, endM)!);

  let ascentM = 0;
  let descentM = 0;
  let ref = elevations[0]!;
  for (const e of elevations) {
    const delta = e - ref;
    if (delta > hysteresisM) {
      ascentM += delta;
      ref = e;
    } else if (delta < -hysteresisM) {
      descentM += -delta;
      ref = e;
    }
  }
  return { ascentM, descentM };
}

/** Durée DIN cumulée (non arrondie) du départ à l'abscisse atM. */
function cumulativeMinutes(profile: ElevationProfile, atM: number): number {
  const { ascentM, descentM } = segmentStats(profile, 0, atM);
  return dinMinutes(atM, ascentM, descentM);
}

/** Durée DIN cumulée en minutes du départ à l'abscisse atM. */
export function cumulativeDurationMin(profile: ElevationProfile, atM: number): number {
  return Math.round(cumulativeMinutes(profile, atM));
}

/** Abscisse où la durée cumulée atteint la cible (recherche dichotomique). */
function abscissaAtDuration(
  profile: ElevationProfile,
  lengthM: number,
  targetMin: number,
): number {
  let lo = 0;
  let hi = lengthM;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (cumulativeMinutes(profile, mid) < targetMin) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return hi;
}

/**
 * Fraction de la durée d'une étape idéale (totalMin / days) au-delà de
 * laquelle une coupure n'est PAS rabattue sur un spot : rabattre un bivouac
 * situé à plus d'une demi-étape de la cible déséquilibrerait le trip (étapes
 * dégénérées, parfois de quelques mètres, quand les spots sont rares ou mal
 * placés). Au-delà du plafond, on préfère l'abscisse idéale.
 */
const MAX_SNAP_FRACTION = 0.5;

/**
 * Coupures suggérées pour un trip de `days` jours : cibles aux fractions de
 * la durée totale, chacune rabattue sur le spot minimisant l'écart de durée
 * cumulée — à condition que cet écart reste sous le plafond
 * (MAX_SNAP_FRACTION d'une étape idéale) ; sinon, ou sans spot disponible sur
 * le tronçon, coupure à l'abscisse idéale. La croissance stricte est
 * garantie. Retourne days−1 valeurs (alongM).
 */
export function suggestCuts(
  profile: ElevationProfile,
  lengthM: number,
  spots: readonly { alongM: number }[],
  days: number,
): number[] {
  if (days <= 1) return [];
  const totalMin = cumulativeMinutes(profile, lengthM);
  const maxSnapDiffMin = (totalMin / days) * MAX_SNAP_FRACTION;
  const cuts: number[] = [];
  for (let i = 1; i < days; i++) {
    const targetMin = (totalMin * i) / days;
    const prev = cuts.length > 0 ? cuts[cuts.length - 1]! : 0;
    let best: number | null = null;
    let bestDiff = Infinity;
    for (const { alongM } of spots) {
      if (alongM <= prev || alongM >= lengthM) continue;
      const diff = Math.abs(cumulativeMinutes(profile, alongM) - targetMin);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = alongM;
      }
    }
    // Ne rabattre que si le spot reste dans le plafond d'écart de durée.
    const snap = best !== null && bestDiff <= maxSnapDiffMin ? best : null;
    const ideal = Math.round(abscissaAtDuration(profile, lengthM, targetMin));
    cuts.push(snap ?? Math.max(prev + 1, Math.min(ideal, lengthM - 1)));
  }
  return cuts;
}

/** Étapes dérivées des coupures ; endSpot = spot dont alongM === coupure. */
export function computeStages<T extends { alongM: number }>(
  profile: ElevationProfile,
  lengthM: number,
  spots: readonly T[],
  cuts: readonly number[],
): PlanStage<T>[] {
  const bounds = [0, ...cuts, lengthM];
  const stages: PlanStage<T>[] = [];
  for (let i = 0; i + 1 < bounds.length; i++) {
    const startM = bounds[i]!;
    const endM = bounds[i + 1]!;
    const { ascentM, descentM } = segmentStats(profile, startM, endM);
    const isLast = i + 2 === bounds.length;
    stages.push({
      dayIndex: i,
      startM,
      endM,
      distanceM: endM - startM,
      ascentM,
      descentM,
      durationMin: durationDIN33466(endM - startM, ascentM, descentM),
      endSpot: isLast ? null : (spots.find((s) => s.alongM === endM) ?? null),
    });
  }
  return stages;
}

/** Déplace la coupure `index`, clampée strictement entre ses voisines. */
export function moveCut(
  cuts: readonly number[],
  index: number,
  newAlongM: number,
  lengthM: number,
): number[] {
  const lower = (index > 0 ? cuts[index - 1]! : 0) + 1;
  const upper = (index + 1 < cuts.length ? cuts[index + 1]! : lengthM) - 1;
  const next = [...cuts];
  next[index] = Math.max(lower, Math.min(upper, Math.round(newAlongM)));
  return next;
}

/** Spots candidats pour la coupure `index` (strictement entre ses voisines). */
export function cutCandidates<T extends { alongM: number }>(
  spots: readonly T[],
  cuts: readonly number[],
  index: number,
  lengthM: number,
): T[] {
  const lower = index > 0 ? cuts[index - 1]! : 0;
  const upper = index + 1 < cuts.length ? cuts[index + 1]! : lengthM;
  return spots
    .filter((s) => s.alongM > lower && s.alongM < upper)
    .sort((a, b) => a.alongM - b.alongM);
}
