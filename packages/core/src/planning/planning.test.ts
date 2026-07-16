import { describe, expect, it } from "vitest";
import { pointAtM } from "../geo";
import {
  computeStages,
  cumulativeDurationMin,
  cutCandidates,
  durationDIN33466,
  moveCut,
  nextBivouacSpot,
  segmentStats,
  suggestCuts,
} from "./index";

describe("nextBivouacSpot", () => {
  const spots = [
    { alongM: 3200, score: 0.8 },
    { alongM: 1200, score: 0.6 },
    { alongM: 5400, score: 0.9 },
  ];

  it("retourne le premier spot strictement devant, même non trié", () => {
    expect(nextBivouacSpot(1000, spots)?.alongM).toBe(1200);
    expect(nextBivouacSpot(1200, spots)?.alongM).toBe(3200);
  });

  it("retourne null quand plus aucun spot devant", () => {
    expect(nextBivouacSpot(6000, spots)).toBeNull();
    expect(nextBivouacSpot(0, [])).toBeNull();
  });
});

describe("durationDIN33466", () => {
  it("reproduit la valeur de référence du backend Go", () => {
    // Miroir de seed_test.go : 12 km, 800 m D+, 400 m D- ≈ 298 min.
    expect(Math.abs(durationDIN33466(12_000, 800, 400) - 298)).toBeLessThanOrEqual(2);
  });

  it("terrain plat : 4 km/h", () => {
    expect(durationDIN33466(4_000, 0, 0)).toBe(60);
    expect(durationDIN33466(12_000, 0, 0)).toBe(180);
  });

  it("zéro partout", () => {
    expect(durationDIN33466(0, 0, 0)).toBe(0);
  });
});

describe("segmentStats", () => {
  const profile = [
    [0, 1000],
    [1000, 1100],
    [2000, 1050],
    [3000, 1150],
  ] as const;

  it("cumule D+/D- sur tout le profil", () => {
    expect(segmentStats(profile, 0, 3000)).toEqual({ ascentM: 200, descentM: 50 });
  });

  it("interpole les altitudes aux bornes du segment", () => {
    // 500 m → 1050 m ; 2500 m → 1100 m : séquence 1050, 1100, 1050, 1100.
    expect(segmentStats(profile, 500, 2500)).toEqual({ ascentM: 100, descentM: 50 });
  });

  it("filtre le bruit sous l'hystérésis (10 m par défaut)", () => {
    const noisy = [
      [0, 1000],
      [100, 1005],
      [200, 1000],
      [300, 1008],
    ] as const;
    expect(segmentStats(noisy, 0, 300)).toEqual({ ascentM: 0, descentM: 0 });
  });

  it("segment vide ou profil vide → zéro", () => {
    expect(segmentStats(profile, 1500, 1500)).toEqual({ ascentM: 0, descentM: 0 });
    expect(segmentStats([], 0, 1000)).toEqual({ ascentM: 0, descentM: 0 });
  });
});

describe("cumulativeDurationMin", () => {
  it("croît linéairement sur un profil plat", () => {
    const flat = [
      [0, 1000],
      [4000, 1000],
    ] as const;
    expect(cumulativeDurationMin(flat, 0)).toBe(0);
    expect(cumulativeDurationMin(flat, 2000)).toBe(30);
    expect(cumulativeDurationMin(flat, 4000)).toBe(60);
  });

  it("intègre le dénivelé (DIN 33466)", () => {
    // 1 500 m de montée sur 5 km puis 5 km plat :
    // horizontal 2,5 h, vertical 5 h → (5 + 1,25) × 60 = 375 min.
    const climb = [
      [0, 0],
      [5000, 1500],
      [10_000, 1500],
    ] as const;
    expect(cumulativeDurationMin(climb, 10_000)).toBe(375);
  });
});

describe("suggestCuts", () => {
  const flat12 = [
    [0, 1000],
    [12_000, 1000],
  ] as const;

  it("un jour → aucune coupure", () => {
    expect(suggestCuts(flat12, 12_000, [{ alongM: 6000 }], 1)).toEqual([]);
  });

  it("rabat la coupure sur le spot le plus proche de la mi-durée", () => {
    const spots = [{ alongM: 3000 }, { alongM: 6000 }, { alongM: 9000 }];
    expect(suggestCuts(flat12, 12_000, spots, 2)).toEqual([6000]);
    expect(suggestCuts(flat12, 12_000, spots, 3)).toEqual([3000, 9000]);
  });

  it("équilibre en durée, pas en distance", () => {
    // Grosse montée au début : la mi-durée est vers 2 778 m, pas 5 000 m.
    const climb = [
      [0, 0],
      [5000, 1500],
      [10_000, 1500],
    ] as const;
    const spots = [{ alongM: 2800 }, { alongM: 5000 }];
    expect(suggestCuts(climb, 10_000, spots, 2)).toEqual([2800]);
  });

  it("garantit la croissance stricte quand les spots sont agglutinés", () => {
    const spots = [{ alongM: 3900 }, { alongM: 4000 }, { alongM: 4100 }];
    const cuts = suggestCuts(flat12, 12_000, spots, 3);
    expect(cuts).toHaveLength(2);
    expect(cuts[1]!).toBeGreaterThan(cuts[0]!);
  });

  it("sans spot disponible → coupure à l'abscisse idéale", () => {
    expect(suggestCuts(flat12, 12_000, [], 3)).toEqual([4000, 8000]);
  });

  it("ne rabat pas sur un spot trop éloigné de la cible (plafond d'écart)", () => {
    // Un seul spot, mal placé tout au début : le rabattre créerait une étape
    // minuscule. Au-delà du plafond (une demi-étape), on garde l'idéal.
    expect(suggestCuts(flat12, 12_000, [{ alongM: 200 }], 2)).toEqual([6000]);
  });

  it("rabat encore quand le spot reste sous le plafond d'écart", () => {
    // Spot à 5 000 m : mi-durée à 6 000 m, écart ≈ 30 min < plafond 45 min.
    expect(suggestCuts(flat12, 12_000, [{ alongM: 5000 }], 2)).toEqual([5000]);
  });
});

describe("computeStages", () => {
  const flat12 = [
    [0, 1000],
    [12_000, 1000],
  ] as const;
  const spots = [{ alongM: 6000, score: 0.9 }];

  it("dérive les étapes des coupures, endSpot résolu par alongM", () => {
    const stages = computeStages(flat12, 12_000, spots, [6000]);
    expect(stages).toHaveLength(2);
    expect(stages[0]).toMatchObject({
      dayIndex: 0,
      startM: 0,
      endM: 6000,
      distanceM: 6000,
      ascentM: 0,
      descentM: 0,
      durationMin: 90,
    });
    expect(stages[0]!.endSpot).toBe(spots[0]);
    expect(stages[1]).toMatchObject({ dayIndex: 1, startM: 6000, endM: 12_000 });
    expect(stages[1]!.endSpot).toBeNull();
  });

  it("la somme des distances vaut la longueur totale", () => {
    const stages = computeStages(flat12, 12_000, spots, [3000, 7000]);
    const total = stages.reduce((sum, s) => sum + s.distanceM, 0);
    expect(total).toBe(12_000);
  });

  it("coupure hors spot → endSpot null", () => {
    const stages = computeStages(flat12, 12_000, spots, [5000]);
    expect(stages[0]!.endSpot).toBeNull();
  });
});

describe("moveCut", () => {
  it("déplace librement dans les bornes", () => {
    expect(moveCut([4000, 8000], 0, 5000, 12_000)).toEqual([5000, 8000]);
  });

  it("clampe strictement entre les coupures voisines", () => {
    expect(moveCut([4000, 8000], 0, 9000, 12_000)).toEqual([7999, 8000]);
    expect(moveCut([4000, 8000], 1, 2000, 12_000)).toEqual([4000, 4001]);
  });

  it("clampe dans (0, lengthM)", () => {
    expect(moveCut([4000], 0, 0, 12_000)).toEqual([1]);
    expect(moveCut([4000], 0, 15_000, 12_000)).toEqual([11_999]);
  });
});

describe("pointAtM", () => {
  // Segment plein nord d'environ 2 × 111,2 m.
  const line = [
    { lat: 45.924, lng: 6.863 },
    { lat: 45.925, lng: 6.863 },
    { lat: 45.926, lng: 6.863 },
  ];

  it("interpole le long de la polyligne", () => {
    const mid = pointAtM(line, 111.2)!;
    expect(mid.lat).toBeCloseTo(45.925, 4);
    expect(mid.lng).toBeCloseTo(6.863, 6);
    const quarter = pointAtM(line, 55.6)!;
    expect(quarter.lat).toBeCloseTo(45.9245, 4);
  });

  it("borne aux extrémités", () => {
    expect(pointAtM(line, -50)).toEqual(line[0]);
    expect(pointAtM(line, 10_000)).toEqual(line[2]);
  });

  it("polyligne vide → null", () => {
    expect(pointAtM([], 100)).toBeNull();
  });
});

describe("cutCandidates", () => {
  const spots = [
    { alongM: 9000 },
    { alongM: 2000 },
    { alongM: 5000 },
    { alongM: 3000 },
  ];

  it("spots strictement entre les coupures voisines, triés", () => {
    expect(cutCandidates(spots, [4000, 8000], 0, 12_000).map((s) => s.alongM)).toEqual([
      2000, 3000, 5000,
    ]);
    expect(cutCandidates(spots, [4000, 8000], 1, 12_000).map((s) => s.alongM)).toEqual([
      5000, 9000,
    ]);
  });

  it("exclut les bornes elles-mêmes", () => {
    expect(
      cutCandidates([{ alongM: 4000 }, { alongM: 6000 }], [4000, 8000], 1, 12_000).map(
        (s) => s.alongM,
      ),
    ).toEqual([6000]);
  });
});
