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

/** Barème DIN non arrondi d'un tronçon du profil de référence. */
function dinRef(startM: number, endM: number): number {
  const { ascentM, descentM } = segmentStats(PROFILE_REF, startM, endM);
  return dinDurationMinExact(endM - startM, ascentM, descentM);
}

describe("initialEtaState", () => {
  it("démarre au barème DIN pur, sans historique ni ancre", () => {
    expect(initialEtaState()).toEqual({
      smoothedFactor: 1,
      lastActiveMs: 0,
      startAlongM: null,
      startActiveMs: null,
    });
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

  it("ancre le premier update : un guidage démarré à mi-parcours reste prior, sans facteur parasite", () => {
    // Départ à mi-sentier (sortie relancée, guidage ouvert en cours de rando) :
    // l'abscisse est déjà grande mais RIEN n'a été observé — l'estimation doit
    // être le barème pur du restant, pas un facteur écrasé au plancher.
    const startAlongM = 3000;
    const result = updateEta(initialEtaState(), {
      alongM: startAlongM,
      totalM: TOTAL_M,
      activeMs: 0,
      profile: PROFILE_REF,
    });

    expect(result.basis).toBe("prior");
    const expectedMin = dinRef(startAlongM, TOTAL_M);
    expect(Math.abs(result.remainingMin - expectedMin)).toBeLessThanOrEqual(1);
    expect(result.state.startAlongM).toBe(startAlongM);
    expect(result.state.startActiveMs).toBe(0);
  });

  it("reprise avec chrono chargé : le temps actif antérieur à l'ancre ne compte pas", () => {
    // Sortie reprise après un kill : le chrono porte déjà 3 h, mais l'ancre se
    // pose au premier update — aucune observation, donc barème pur (et surtout
    // pas un facteur plafonné à 3 comme si le randonneur n'avançait plus).
    const result = updateEta(initialEtaState(), {
      alongM: 500,
      totalM: TOTAL_M,
      activeMs: 3 * 60 * 60_000,
      profile: PROFILE_REF,
    });

    expect(result.basis).toBe("prior");
    const expectedMin = dinRef(500, TOTAL_M);
    expect(Math.abs(result.remainingMin - expectedMin)).toBeLessThanOrEqual(1);
  });

  it("calibre sur le tronçon observé depuis l'ancre : départ à mi-parcours, marcheur 2x plus lent", () => {
    // Ancre à 3000 m, progression observée 3000 -> 5000 en 2x le barème du
    // tronçon : le facteur doit converger vers 2 pour le restant.
    const startAlongM = 3000;
    const endAlongM = 5000;
    const observedMin = dinRef(startAlongM, endAlongM);
    const finalActiveMs = observedMin * 2 * 60_000;

    let state = updateEta(initialEtaState(), {
      alongM: startAlongM,
      totalM: TOTAL_M,
      activeMs: 0,
      profile: PROFILE_REF,
    }).state;

    const ticks = 6;
    let result = null as ReturnType<typeof updateEta> | null;
    for (let i = 1; i <= ticks; i++) {
      result = updateEta(state, {
        alongM: startAlongM + ((endAlongM - startAlongM) * i) / ticks,
        totalM: TOTAL_M,
        activeMs: (finalActiveMs * i) / ticks,
        profile: PROFILE_REF,
      });
      state = result.state;
    }

    expect(result!.basis).toBe("observed");
    const target = 2 * dinRef(endAlongM, TOTAL_M);
    expect(Math.abs(result!.remainingMin - target)).toBeLessThanOrEqual(0.1 * target);
  });

  it("converge vers le facteur observé quand la confiance est pleine (marcheur 2x plus lent)", () => {
    const alongM = 750; // tronçon dont le barème DIN tourne autour de 20 min
    const behindMin = dinRef(0, alongM);
    const aheadMin = dinRef(alongM, TOTAL_M);

    // Allure réelle = 2x le barème DIN sur le tronçon parcouru depuis l'ancre.
    const finalActiveMs = behindMin * 2 * 60_000;

    // Ancre au départ, puis plusieurs ticks rapprochés (guidage réel) pour
    // laisser l'EMA (tau = 3 min) converger progressivement vers la cible.
    let state = updateEta(initialEtaState(), {
      alongM: 0,
      totalM: TOTAL_M,
      activeMs: 0,
      profile: PROFILE_REF,
    }).state;

    const ticks = 5;
    let result = null as ReturnType<typeof updateEta> | null;
    for (let i = 1; i <= ticks; i++) {
      result = updateEta(state, {
        alongM: (alongM * i) / ticks,
        totalM: TOTAL_M,
        activeMs: (finalActiveMs * i) / ticks,
        profile: PROFILE_REF,
      });
      state = result.state;
    }

    expect(result!.basis).toBe("observed");
    const target = 2 * aheadMin;
    expect(Math.abs(result!.remainingMin - target)).toBeLessThanOrEqual(0.1 * target);
  });

  it("fondu à mi-confiance : estimation strictement entre prior et observé", () => {
    // Sans profil (barème plat) : comportement isolé de la pondération de
    // confiance, indépendant du relief. Ancre posée à (0, 0) puis un update
    // à mi-fenêtre de confiance.
    const behindMin = 6.25; // choisi pour obtenir activeMin = 12,5 -> w = 0,5 pile
    const alongM = behindMin / 0.015; // dinDurationMinExact(alongM,0,0) = alongM*0.015
    const remainingM = 5000;
    const totalM = alongM + remainingM;
    const activeMs = 12.5 * 60_000; // w = (12,5 - 5) / 15 = 0,5

    const aheadMin = dinDurationMinExact(remainingM, 0, 0);
    const priorMin = Math.round(aheadMin);
    const observedMin = Math.round(2 * aheadMin); // kRaw = obsActiveMin/behindMin = 2

    const anchored = updateEta(initialEtaState(), {
      alongM: 0,
      totalM,
      activeMs: 0,
      profile: null,
    }).state;
    const result = updateEta(anchored, { alongM, totalM, activeMs, profile: null });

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

    const anchored = updateEta(initialEtaState(), {
      alongM: 0,
      totalM,
      activeMs: 0,
      profile: null,
    }).state;
    const result = updateEta(anchored, { alongM, totalM, activeMs, profile: null });

    const target = 2 * flatAheadMin;
    expect(Math.abs(result.remainingMin - target)).toBeLessThanOrEqual(0.1 * target);
    expect(Number.isFinite(result.remainingMin)).toBe(true);
  });

  it("arrêt prolongé sans pause : le facteur personnel est plafonné", () => {
    const alongM = 750;
    const aheadMin = dinRef(alongM, TOTAL_M);

    const anchored = updateEta(initialEtaState(), {
      alongM: 0,
      totalM: TOTAL_M,
      activeMs: 0,
      profile: PROFILE_REF,
    }).state;
    const result = updateEta(anchored, {
      alongM,
      totalM: TOTAL_M,
      activeMs: 3 * 60 * 60_000, // 3 h pour 750 m : bien au-delà du plafond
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

  it("lissage temporel : un tick de 30 s ne fait bouger le facteur que d'~15 % de l'écart", () => {
    // État construit explicitement (ancre au départ, facteur stabilisé à 1),
    // puis un tick de 30 s où kTarget saute à 3 : 400 m parcourus = 6 min de
    // barème plat pour 21,5 min actives, kRaw = 3,58 plafonné à 3. Seule la
    // dynamique de lissage temporel est mesurée.
    const state: EtaState = {
      smoothedFactor: 1,
      lastActiveMs: 21 * 60_000,
      startAlongM: 0,
      startActiveMs: 0,
    };
    const alongM = 400; // barème plat = 6 min depuis l'ancre 0
    const activeMs = 21.5 * 60_000; // kRaw = 21,5 / 6 = 3,58 -> plafonné à 3

    const result = updateEta(state, { alongM, totalM: 10_000, activeMs, profile: null });

    const alpha = 1 - Math.exp(-0.5 / ETA_SMOOTHING_TAU_MIN); // dt = 0,5 min
    const expectedFactor = 1 + alpha * (3 - 1); // kTarget = 3 (w plein)
    expect(result.state.smoothedFactor).toBeCloseTo(expectedFactor, 6);
    expect(alpha).toBeCloseTo(0.1535, 3); // ~15 % de l'écart, comme attendu
  });

  it("pureté : ne mute jamais l'état reçu", () => {
    const state: EtaState = {
      smoothedFactor: 1.7,
      lastActiveMs: 42_000,
      startAlongM: 100,
      startActiveMs: 10_000,
    };
    const before = structuredClone(state);

    updateEta(state, {
      alongM: 500,
      totalM: TOTAL_M,
      activeMs: 60_000,
      profile: PROFILE_REF,
    });

    expect(state).toEqual(before);
  });

  it("entrées dégénérées : jamais NaN, basis prior, état inchangé (ancre comprise)", () => {
    const state: EtaState = {
      smoothedFactor: 1.3,
      lastActiveMs: 5_000,
      startAlongM: null,
      startActiveMs: null,
    };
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
      expect(result.state).toEqual(state); // état inchangé, l'ancre ne se pose pas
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
