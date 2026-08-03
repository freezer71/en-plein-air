import { describe, expect, it } from "vitest";
import { buildElevationSegments, classifySlope, nextSlopeAt } from "./index";

describe("buildElevationSegments", () => {
  it("profil vide ou à un seul point → aucun segment", () => {
    expect(buildElevationSegments([])).toEqual([]);
    expect(buildElevationSegments([[0, 1000]])).toEqual([]);
  });

  it("montée monotone → 1 segment montée, pente ≈ 15 %, niveau raide", () => {
    const profile = [
      [0, 1000],
      [1000, 1150],
    ] as const;
    const segments = buildElevationSegments(profile);
    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({ startM: 0, endM: 1000, kind: "montee", level: "raide" });
    expect(segments[0]!.gainM).toBeCloseTo(150, 5);
    expect(segments[0]!.dropM).toBe(0);
    expect(segments[0]!.gradePct).toBeCloseTo(15, 5);
  });

  it("profil en V (descente puis montée) → 2 segments, frontière au point bas", () => {
    const profile = [
      [0, 1200],
      [1000, 1000], // point bas
      [2000, 1150],
    ] as const;
    const segments = buildElevationSegments(profile);
    expect(segments.map((s) => s.kind)).toEqual(["descente", "montee"]);
    expect(segments[0]!.endM).toBe(1000);
    expect(segments[1]!.startM).toBe(1000);
  });

  it("bruit ± 5 m (sous l'hystérésis) sur une montée franche → toujours 1 segment", () => {
    const profile = [
      [0, 1000],
      [300, 1080],
      [600, 1075], // -5 m : bruit, sous les 10 m d'hystérésis
      [900, 1160],
      [1200, 1155], // -5 m : bruit
      [1500, 1250],
    ] as const;
    const segments = buildElevationSegments(profile);
    expect(segments).toHaveLength(1);
    expect(segments[0]!.kind).toBe("montee");
  });

  it("rebond de -15 m sur 100 m au milieu d'une montée → refondu, 1 seul segment", () => {
    // > hystérésis (10 m) mais chaque bras du rebond (50 m) < MIN_SEGMENT_M (200 m).
    const profile = [
      [0, 1000],
      [1000, 1225],
      [1050, 1210], // rebond : -15 m
      [1100, 1225], // rebond : +15 m, retour sur la montée
      [2000, 1300],
    ] as const;
    const segments = buildElevationSegments(profile);
    expect(segments).toHaveLength(1);
    expect(segments[0]!.kind).toBe("montee");
    expect(segments[0]!.gainM).toBeCloseTo(300, 5);
  });

  it("faux plat +15 m sur 2 000 m (0,75 %) → plat, niveau null", () => {
    const profile = [
      [0, 1000],
      [2000, 1015],
    ] as const;
    const segments = buildElevationSegments(profile);
    expect(segments).toHaveLength(1);
    expect(segments[0]!.kind).toBe("plat");
    expect(segments[0]!.level).toBeNull();
  });

  it("montée-plat-descente → 3 segments dans l'ordre", () => {
    // Deux courtes bascules (10 m sur 10 m) referment le plat sur lui-même :
    // elles sont sous MIN_SEGMENT_M et se refondent dans le plat en passe 3.
    const profile = [
      [0, 1000],
      [800, 1200], // sommet
      [2800, 1185], // fin du plat (-15 m sur 2 000 m, faux plat)
      [2810, 1200], // bascule avant la vraie descente
      [3810, 1000], // vraie descente
    ] as const;
    const segments = buildElevationSegments(profile);
    expect(segments.map((s) => s.kind)).toEqual(["montee", "plat", "descente"]);
    expect(segments[0]!.startM).toBe(0);
    expect(segments[1]!.level).toBeNull();
    expect(segments[2]!.endM).toBe(3810);
  });
});

describe("classifySlope", () => {
  it("classe sur des bornes exactes", () => {
    expect(classifySlope(4.9)).toBe("douce");
    expect(classifySlope(5)).toBe("moderee");
    expect(classifySlope(9.9)).toBe("moderee");
    expect(classifySlope(10)).toBe("soutenue");
    expect(classifySlope(15)).toBe("raide");
  });

  it("classe sur la valeur absolue en descente", () => {
    expect(classifySlope(-4.9)).toBe("douce");
    expect(classifySlope(-9.9)).toBe("moderee");
    expect(classifySlope(-10)).toBe("soutenue");
    expect(classifySlope(-15)).toBe("raide");
  });
});

describe("nextSlopeAt", () => {
  // Montée franche, descente franche, montée franche : trois retournements
  // nets, aucune fusion (chaque bras fait 500 m ≥ MIN_SEGMENT_M).
  const alternating = [
    [0, 1000],
    [500, 1200], // sommet
    [1000, 1000], // creux
    [1500, 1300],
  ] as const;
  const alternatingSegments = buildElevationSegments(alternating);

  it("alongM = 0 dans une montée → inSegment, startsInM 0, segment entier devant", () => {
    const result = nextSlopeAt(alternating, alternatingSegments, 0);
    expect(result?.kind).toBe("montee");
    expect(result?.inSegment).toBe(true);
    expect(result?.startsInM).toBe(0);
    expect(result?.aheadDistanceM).toBe(500);
  });

  it("au milieu de la montée : reste et dénivelé restants strictement plus petits", () => {
    const atStart = nextSlopeAt(alternating, alternatingSegments, 0)!;
    const atMid = nextSlopeAt(alternating, alternatingSegments, 250)!;
    expect(atMid.aheadDistanceM).toBeLessThan(atStart.aheadDistanceM);
    expect(atMid.aheadElevationM).toBeLessThan(atStart.aheadElevationM);
  });

  it("dans un plat central → annonce la prochaine descente, pas encore dedans", () => {
    const profile = [
      [0, 1000],
      [800, 1200],
      [2800, 1185],
      [2810, 1200],
      [3810, 1000],
    ] as const;
    const segments = buildElevationSegments(profile);
    const result = nextSlopeAt(profile, segments, 1500); // au milieu du plat 800-2810
    expect(result?.kind).toBe("descente");
    expect(result?.inSegment).toBe(false);
    expect(result?.startsInM).toBeGreaterThan(0);
  });

  it("après la dernière pente, au-delà du profil, ou profil tout plat → null", () => {
    expect(nextSlopeAt(alternating, alternatingSegments, 4000)).toBeNull();

    const flat = [
      [0, 1000],
      [1000, 1005],
    ] as const;
    expect(nextSlopeAt(flat, buildElevationSegments(flat), 0)).toBeNull();
  });

  it("alongM négatif → première pente du profil", () => {
    const result = nextSlopeAt(alternating, alternatingSegments, -100);
    expect(result?.kind).toBe("montee");
    expect(result?.inSegment).toBe(false);
    expect(result?.startsInM).toBe(100);
  });

  it("reliquat < 20 m avant la fin d'un segment → segment suivant, ou null", () => {
    // 15 m de reliquat sur la montée (0-500) : on saute à la descente suivante.
    const next = nextSlopeAt(alternating, alternatingSegments, 485);
    expect(next?.kind).toBe("descente");

    // Même chose sur la toute dernière pente : plus rien après → null.
    const profile = [
      [0, 1000],
      [800, 1200],
      [2800, 1185],
      [2810, 1200],
      [3810, 1000],
    ] as const;
    const segments = buildElevationSegments(profile);
    expect(nextSlopeAt(profile, segments, 3795)).toBeNull();
  });
});
