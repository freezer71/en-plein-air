import { elevationAtM } from "../geo/index";

/** Profil altimétrique : paires [distance cumulée (m), altitude (m)]. */
export type ElevationProfile = readonly (readonly [number, number])[];

/** Nature d'un tronçon du profil altimétrique. */
export type SegmentKind = "montee" | "descente" | "plat";

/** Classe de pente moyenne d'un segment, calculée sur la valeur absolue. */
export type SlopeLevel = "douce" | "moderee" | "soutenue" | "raide";

/**
 * Hystérésis d'altitude (m) pour détecter les retournements du profil —
 * même seuil que `segmentStats` (miroir du seed Go) : sans elle, le bruit du
 * MNT créerait un retournement à chaque échantillon.
 */
export const SEGMENT_HYSTERESIS_M = 10;

/**
 * Pente moyenne (%) en dessous de laquelle un segment est un faux plat, non
 * annoncé au randonneur (bruit de mesure plutôt que relief perceptible).
 */
export const FLAT_MAX_GRADE_PCT = 2;

/**
 * Longueur minimale (m) d'un segment après retournements bruts : en dessous,
 * il s'agit d'un micro-rebond du MNT (pas un vrai changement de relief) et il
 * est fondu dans le segment voisin le plus long.
 */
export const MIN_SEGMENT_M = 200;

/** Segment du profil altimétrique, borné en distance, classé en pente. */
export interface ElevationSegment {
  startM: number;
  endM: number;
  distanceM: number;
  /** Dénivelé positif net, après lissage (≥ 0). */
  gainM: number;
  /** Dénivelé négatif net, après lissage (≥ 0). */
  dropM: number;
  /** Pente moyenne SIGNÉE (%) : positive en montée, négative en descente. */
  gradePct: number;
  kind: SegmentKind;
  /** Classe de pente, ou null si le segment est un plat. */
  level: SlopeLevel | null;
}

/**
 * Classe une pente (%) en niveau, sur sa valeur absolue : le sens (montée ou
 * descente) est porté par ailleurs (`SegmentKind`, signe de `gradePct`).
 */
export function classifySlope(gradePct: number): SlopeLevel {
  const abs = Math.abs(gradePct);
  if (abs < 5) return "douce";
  if (abs < 10) return "moderee";
  if (abs < 15) return "soutenue";
  return "raide";
}

/** Segment brut entre deux retournements, avant fusion (passe 2 et 3). */
interface RawSegment {
  startM: number;
  endM: number;
  distanceM: number;
  /** Dénivelé net (signé) sur le segment. */
  deltaAltM: number;
  gradePct: number;
  kind: SegmentKind;
}

/** Nature d'un tronçon à partir de sa pente (%) et de son dénivelé net signé. */
function classifyKind(gradePct: number, deltaAltM: number): SegmentKind {
  if (Math.abs(gradePct) < FLAT_MAX_GRADE_PCT) return "plat";
  return deltaAltM > 0 ? "montee" : "descente";
}

/**
 * Indices des points de retournement du profil (passe 1) : marche du profil
 * en gardant l'extrême candidat courant dans le sens en cours ; un
 * retournement n'est retenu que lorsque l'altitude s'écarte de plus de
 * `hysteresisM` de cet extrême, dans le sens opposé. Premier et dernier
 * échantillon toujours retenus (dédupliqués s'ils coïncident avec un
 * retournement déjà retenu).
 */
function turningPointIndices(profile: ElevationProfile, hysteresisM: number): number[] {
  const lastIdx = profile.length - 1;
  const points: number[] = [0];

  const push = (idx: number): void => {
    if (points[points.length - 1] !== idx) points.push(idx);
  };

  // Avant qu'un sens ne soit établi, on suit à la fois le minimum et le
  // maximum courants : le premier des deux à s'écarter de plus de
  // `hysteresisM` détermine le sens initial (montée ou descente).
  let direction: 0 | 1 | -1 = 0;
  let candidateMinIdx = 0;
  let candidateMaxIdx = 0;
  let extremeIdx = 0;

  for (let i = 1; i <= lastIdx; i++) {
    const alt = profile[i]![1];

    if (direction === 0) {
      if (alt - profile[candidateMinIdx]![1] > hysteresisM) {
        push(candidateMinIdx);
        direction = 1;
        extremeIdx = i;
      } else if (profile[candidateMaxIdx]![1] - alt > hysteresisM) {
        push(candidateMaxIdx);
        direction = -1;
        extremeIdx = i;
      } else {
        if (alt > profile[candidateMaxIdx]![1]) candidateMaxIdx = i;
        if (alt < profile[candidateMinIdx]![1]) candidateMinIdx = i;
      }
      continue;
    }

    if (direction === 1) {
      // On cherche le sommet : tant que ça monte (ou stagne), on avance
      // l'extrême candidat ; une chute franche confirme le retournement.
      if (alt >= profile[extremeIdx]![1]) {
        extremeIdx = i;
      } else if (profile[extremeIdx]![1] - alt > hysteresisM) {
        push(extremeIdx);
        direction = -1;
        extremeIdx = i;
      }
    } else {
      // direction === -1 : on cherche le creux, symétriquement.
      if (alt <= profile[extremeIdx]![1]) {
        extremeIdx = i;
      } else if (alt - profile[extremeIdx]![1] > hysteresisM) {
        push(extremeIdx);
        direction = 1;
        extremeIdx = i;
      }
    }
  }

  push(lastIdx);
  return points;
}

/** Fusionne deux segments bruts consécutifs, recalculant pente/nature. */
function mergeTwo(a: RawSegment, b: RawSegment): RawSegment {
  const startM = a.startM;
  const endM = b.endM;
  const distanceM = endM - startM;
  const deltaAltM = a.deltaAltM + b.deltaAltM;
  const gradePct = distanceM > 0 ? (deltaAltM / distanceM) * 100 : 0;
  return { startM, endM, distanceM, deltaAltM, gradePct, kind: classifyKind(gradePct, deltaAltM) };
}

/**
 * Passe 3 : fond les segments trop courts dans leur voisin le plus long puis
 * les segments adjacents de même nature, jusqu'à stabilité. Chaque fusion
 * réduit strictement le nombre de segments, la boucle termine donc toujours.
 */
function mergeUntilStable(raw: RawSegment[]): RawSegment[] {
  let segments = raw;

  while (segments.length > 1) {
    const shortIdx = segments.findIndex((s) => s.distanceM < MIN_SEGMENT_M);
    if (shortIdx !== -1) {
      const leftIdx = shortIdx > 0 ? shortIdx - 1 : null;
      const rightIdx = shortIdx + 1 < segments.length ? shortIdx + 1 : null;
      const neighborIdx =
        leftIdx === null
          ? rightIdx!
          : rightIdx === null
            ? leftIdx
            : segments[leftIdx]!.distanceM >= segments[rightIdx]!.distanceM
              ? leftIdx
              : rightIdx;
      const a = Math.min(shortIdx, neighborIdx);
      segments = [
        ...segments.slice(0, a),
        mergeTwo(segments[a]!, segments[a + 1]!),
        ...segments.slice(a + 2),
      ];
      continue;
    }

    const sameKindIdx = segments.findIndex((s, i) => {
      const next = segments[i + 1];
      return next !== undefined && next.kind === s.kind;
    });
    if (sameKindIdx === -1) break;
    segments = [
      ...segments.slice(0, sameKindIdx),
      mergeTwo(segments[sameKindIdx]!, segments[sameKindIdx + 1]!),
      ...segments.slice(sameKindIdx + 2),
    ];
  }

  return segments;
}

/**
 * Segmente un profil altimétrique en tronçons montée/descente/plat classés
 * par pente, en trois passes : retournements par hystérésis (bruit du MNT),
 * segments bruts entre retournements, puis fusion jusqu'à stabilité des
 * micro-segments et des voisins de même nature. Profil vide ou à un seul
 * point → aucun segment.
 */
export function buildElevationSegments(profile: ElevationProfile): ElevationSegment[] {
  if (profile.length < 2) return [];

  const turningIdx = turningPointIndices(profile, SEGMENT_HYSTERESIS_M);
  const raw: RawSegment[] = [];
  for (let i = 0; i + 1 < turningIdx.length; i++) {
    const a = profile[turningIdx[i]!]!;
    const b = profile[turningIdx[i + 1]!]!;
    const distanceM = b[0] - a[0];
    const deltaAltM = b[1] - a[1];
    const gradePct = distanceM > 0 ? (deltaAltM / distanceM) * 100 : 0;
    raw.push({
      startM: a[0],
      endM: b[0],
      distanceM,
      deltaAltM,
      gradePct,
      kind: classifyKind(gradePct, deltaAltM),
    });
  }

  return mergeUntilStable(raw).map((s) => ({
    startM: s.startM,
    endM: s.endM,
    distanceM: s.distanceM,
    gainM: Math.max(0, s.deltaAltM),
    dropM: Math.max(0, -s.deltaAltM),
    gradePct: s.gradePct,
    kind: s.kind,
    level: s.kind === "plat" ? null : classifySlope(s.gradePct),
  }));
}

/** Prochaine pente (montée ou descente) devant le randonneur. */
export interface UpcomingSlope {
  kind: "montee" | "descente";
  level: SlopeLevel;
  /** Vrai si le randonneur est actuellement dans ce segment. */
  inSegment: boolean;
  /** Distance avant le début du segment (0 s'il est déjà en cours). */
  startsInM: number;
  /** Distance restante du segment (segment entier s'il est encore à venir). */
  aheadDistanceM: number;
  /**
   * D+/D− restant du segment, via `elevationAtM` (pas de prorata linéaire).
   * C'est un dénivelé NET : les contre-pentes déjà absorbées par le lissage
   * de `buildElevationSegments` (rebonds < `MIN_SEGMENT_M` = 200 m, hystérésis
   * `SEGMENT_HYSTERESIS_M` = 10 m) ne sont pas comptées, donc cette valeur
   * minore le D+ cumulé réel restant sur le segment.
   */
  aheadElevationM: number;
  segment: ElevationSegment;
}

/**
 * Première pente non plate devant l'abscisse `alongM` (progression le long
 * du tracé). Un reliquat de moins de 20 m avant la fin d'un segment est
 * ignoré — sans quoi on annoncerait « Montée 10 m » juste avant d'arriver au
 * sommet. `alongM` négatif → première pente du profil. Aucune pente devant
 * (profil tout plat, plus rien de pentu, ou `alongM` au-delà du profil) →
 * `null`.
 */
export function nextSlopeAt(
  profile: ElevationProfile,
  segments: readonly ElevationSegment[],
  alongM: number,
): UpcomingSlope | null {
  for (const segment of segments) {
    if (segment.kind === "plat") continue;
    if (segment.endM <= alongM) continue;
    if (segment.endM - alongM < 20) continue; // reliquat négligeable

    const fromM = Math.max(alongM, segment.startM);
    return {
      kind: segment.kind,
      // Non-null : `level` n'est null que pour les segments plats, exclus ci-dessus.
      level: segment.level!,
      inSegment: alongM >= segment.startM,
      startsInM: Math.max(0, segment.startM - alongM),
      aheadDistanceM: segment.endM - fromM,
      // Non-null : `segments` provient de `profile`, donc non vide dès lors
      // qu'il en existe au moins un.
      aheadElevationM: Math.abs(
        elevationAtM(profile, segment.endM)! - elevationAtM(profile, fromM)!,
      ),
      segment,
    };
  }
  return null;
}
