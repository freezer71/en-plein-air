import { describe, expect, it } from "vitest";
import type { ElevationProfile } from "../elevation/index";
import { dinDurationMinExact, durationDIN33466, segmentStats } from "../planning/index";
import {
  ETA_CONFIDENT_MIN,
  ETA_FACTOR_MAX,
  ETA_FACTOR_MIN,
  ETA_SMOOTHING_TAU_MIN,
  ETA_WARMUP_MIN,
  initialEtaState,
  updateEta,
  type EtaState,
} from "./index";

/** Profil de référence des tests : montée puis léger replat puis remontée. */
const PROFILE_REF: ElevationProfile = [
  [0, 1000],
  [2000, 1200],
  [4000, 1100],
  [6000, 1400],
];
const TOTAL_M = 6000;

describe("initialEtaState", () => {
  it("démarre au barème DIN pur, sans historique", () => {
    expect(initialEtaState()).toEqual({ smoothedFactor: 1, lastActiveMs: 0 });
  });
});

describe("updateEta", () => {
  it("estimation prior pure au départ, sans marche observée", () => {
    const { ascentM, descentM } = segmentStats(PROFILE_REF, 0, TOTAL_M);
    const expectedMin = durationDIN33466(TOTAL_M, ascentM, descentM);

    const result = updateEta(initialEtaState(), {
      alongM: 0,
      totalM: TOTAL_M,
      activeMs: 0,
      profile: PROFILE_REF,
    });

    expect(result.basis).toBe("prior");
    expect(Math.abs(result.remainingMin - expectedMin)).toBeLessThanOrEqual(1);
  });

  it("converge vers le facteur observé quand la confiance est pleine (marcheur 2x plus lent)", () => {
    const alongM = 750; // tronçon dont le barème DIN tourne autour de 20 min
    const { ascentM: behindAscentM, descentM: behindDescentM } = segmentStats(
      PROFILE_REF,
      0,
      alongM,
    );
    const behindMin = dinDurationMinExact(alongM, behindAscentM, behindDescentM);
    const { ascentM: aheadAscentM, descentM: aheadDescentM } = segmentStats(
      PROFILE_REF,
      alongM,
      TOTAL_M,
    );
    const aheadMin = dinDurationMinExact(TOTAL_M - alongM, aheadAscentM, aheadDescentM);

    // Allure réelle = 2x le barème DIN sur le tronçon parcouru.
    const finalActiveMs = behindMin * 2 * 60_000;

    // Plusieurs appels rapprochés (ticks périodiques d'un guidage réel) pour
    // laisser l'EMA (tau = 3 min) converger progressivement vers la cible,
    // plutôt qu'un unique saut qui convergerait trivialement.
    const ticks = 5;
    let state: EtaState = initialEtaState();
    let result = updateEta(state, {
      alongM,
      totalM: TOTAL_M,
      activeMs: 0,
      profile: PROFILE_REF,
    });
    for (let i = 1; i <= ticks; i++) {
      state = result.state;
      result = updateEta(state, {
        alongM,
        totalM: TOTAL_M,
        activeMs: (finalActiveMs * i) / ticks,
        profile: PROFILE_REF,
      });
    }

    expect(result.basis).toBe("observed");
    const target = 2 * aheadMin;
    expect(Math.abs(result.remainingMin - target)).toBeLessThanOrEqual(0.1 * target);
  });

  it("fondu à mi-confiance : estimation strictement entre prior et observé", () => {
    // Sans profil (barème plat) : comportement isolé de la pondération de
    // confiance, indépendant du relief.
    const behindMin = 6.25; // choisi pour obtenir activeMin = 12,5 -> w = 0,5 pile
    const alongM = behindMin / 0.015; // dinDurationMinExact(alongM,0,0) = alongM*0.015
    const remainingM = 5000;
    const totalM = alongM + remainingM;
    const activeMs = 12.5 * 60_000; // w = (12,5 - 5) / 15 = 0,5

    const aheadMin = dinDurationMinExact(remainingM, 0, 0);
    const priorMin = Math.round(aheadMin);
    const observedMin = Math.round(2 * aheadMin); // kRaw = activeMin/behindMin = 2

    const result = updateEta(initialEtaState(), {
      alongM,
      totalM,
      activeMs,
      profile: null,
    });

    expect(result.basis).toBe("blended");
    expect(result.remainingMin).toBeGreaterThan(priorMin);
    expect(result.remainingMin).toBeLessThan(observedMin);
  });

  it("sans profil, barème plat : allure 2x plus lente donne un restant 2x plus long", () => {
    const alongM = 2000;
    const totalM = 8000;
    const remainingM = totalM - alongM;
    const flatBehindMin = dinDurationMinExact(alongM, 0, 0);
    const flatAheadMin = dinDurationMinExact(remainingM, 0, 0);
    const activeMs = flatBehindMin * 2 * 60_000; // 2x le barème plat

    const result = updateEta(initialEtaState(), {
      alongM,
      totalM,
      activeMs,
      profile: null,
    });

    const target = 2 * flatAheadMin;
    expect(Math.abs(result.remainingMin - target)).toBeLessThanOrEqual(0.1 * target);
    expect(Number.isFinite(result.remainingMin)).toBe(true);
  });

  it("arrêt prolongé sans pause : le facteur personnel est plafonné", () => {
    const alongM = 750;
    const { ascentM: aheadAscentM, descentM: aheadDescentM } = segmentStats(
      PROFILE_REF,
      alongM,
      TOTAL_M,
    );
    const aheadMin = dinDurationMinExact(TOTAL_M - alongM, aheadAscentM, aheadDescentM);

    const result = updateEta(initialEtaState(), {
      alongM,
      totalM: TOTAL_M,
      activeMs: 3 * 60 * 60_000, // 3 h sans que la position n'avance
      profile: PROFILE_REF,
    });

    expect(result.state.smoothedFactor).toBeLessThanOrEqual(ETA_FACTOR_MAX + 1e-9);
    expect(result.remainingMin).toBeLessThanOrEqual(ETA_FACTOR_MAX * aheadMin + 1);
    expect(Number.isFinite(result.remainingMin)).toBe(true);
  });

  it("arrivée : restant nul dès que la progression atteint ou dépasse la longueur totale", () => {
    const result = updateEta(initialEtaState(), {
      alongM: 6500,
      totalM: TOTAL_M,
      activeMs: 45 * 60_000,
      profile: PROFILE_REF,
    });
    expect(result.remainingMin).toBe(0);

    const exact = updateEta(initialEtaState(), {
      alongM: TOTAL_M,
      totalM: TOTAL_M,
      activeMs: 45 * 60_000,
      profile: PROFILE_REF,
    });
    expect(exact.remainingMin).toBe(0);
  });

  it("lissage temporel : deux ticks de 30 s ne font bouger le facteur que d'~15 % de l'écart", () => {
    // Sans profil : behindMin ne dépend que de alongM (barème plat), ce qui
    // permet de faire sauter kTarget de 1 à 3 entre deux appels en changeant
    // alongM, tout en ne faisant avancer le temps actif que de 30 s (dt de
    // l'EMA), isolant ainsi la seule dynamique de lissage temporel.
    const firstAlongM = 1400; // behindMin = 21 min
    const firstActiveMs = 21 * 60_000; // ratio = 1 -> kTarget = 1 (w plein)
    const first = updateEta(initialEtaState(), {
      alongM: firstAlongM,
      totalM: 10_000,
      activeMs: firstActiveMs,
      profile: null,
    });
    expect(first.state.smoothedFactor).toBeCloseTo(1, 6);

    const secondAlongM = 400; // behindMin = 6 min
    const secondActiveMs = firstActiveMs + 30_000; // + 30 s actives
    const second = updateEta(first.state, {
      alongM: secondAlongM,
      totalM: 10_000,
      activeMs: secondActiveMs,
      profile: null,
    });

    const alpha = 1 - Math.exp(-0.5 / ETA_SMOOTHING_TAU_MIN); // dt = 0,5 min
    const expectedFactor = 1 + alpha * (3 - 1); // kTarget = 3 (kRaw plafonné)
    expect(second.state.smoothedFactor).toBeCloseTo(expectedFactor, 6);
    expect(alpha).toBeCloseTo(0.1535, 3); // ~15 % de l'écart, comme attendu
  });

  it("pureté : ne mute jamais l'état reçu", () => {
    const state: EtaState = { smoothedFactor: 1.7, lastActiveMs: 42_000 };
    const before = structuredClone(state);

    updateEta(state, {
      alongM: 500,
      totalM: TOTAL_M,
      activeMs: 60_000,
      profile: PROFILE_REF,
    });

    expect(state).toEqual(before);
  });

  it("entrées dégénérées : jamais NaN, basis prior, état inchangé", () => {
    const state: EtaState = { smoothedFactor: 1.3, lastActiveMs: 5_000 };
    const degenerateInputs = [
      { alongM: Number.NaN, totalM: TOTAL_M, activeMs: 0, profile: PROFILE_REF },
      { alongM: -5, totalM: TOTAL_M, activeMs: 0, profile: null },
      { alongM: 0, totalM: -1, activeMs: 0, profile: null },
      { alongM: 0, totalM: TOTAL_M, activeMs: Number.NaN, profile: PROFILE_REF },
      { alongM: 0, totalM: TOTAL_M, activeMs: -100, profile: null },
      { alongM: Number.POSITIVE_INFINITY, totalM: TOTAL_M, activeMs: 0, profile: null },
    ] as const;

    for (const input of degenerateInputs) {
      const result = updateEta(state, input);
      expect(result.basis).toBe("prior");
      expect(result.remainingMin).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(result.remainingMin)).toBe(true);
      expect(Number.isFinite(result.state.smoothedFactor)).toBe(true);
      expect(Number.isFinite(result.state.lastActiveMs)).toBe(true);
      expect(result.state).toEqual(state); // état inchangé
    }
  });

  it("constantes exposées : valeurs exactes du barème (une régression doit échouer ici)", () => {
    expect(ETA_WARMUP_MIN).toBe(5);
    expect(ETA_CONFIDENT_MIN).toBe(20);
    expect(ETA_FACTOR_MIN).toBe(0.4);
    expect(ETA_FACTOR_MAX).toBe(3);
    expect(ETA_SMOOTHING_TAU_MIN).toBe(3);
  });
});
