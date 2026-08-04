/**
 * Estimation de l'heure d'arrivée (ETA) pour l'écran de guidage.
 *
 * Modèle « barème DIN × facteur personnel » : le barème DIN 33466 encode
 * l'effet du relief (une montée ralentit, une descente accélère) — bien
 * mieux qu'une vitesse moyenne brute, qui serait fausse dès que le relief
 * restant diffère de celui déjà parcouru (ex. montée derrière, descente
 * devant). L'allure réellement observée ne sert donc qu'à calibrer un
 * facteur personnel appliqué au barème du tronçon restant, pas à extrapoler
 * une vitesse constante.
 */
import { dinDurationMinExact, segmentStats } from "../planning/index";
import type { ElevationProfile } from "../elevation/index";

/**
 * Temps actif (min) sous ce seuil : aucune confiance dans l'allure observée
 * (le randonneur vient de partir, quelques mètres ne veulent rien dire).
 */
export const ETA_WARMUP_MIN = 5;

/**
 * Temps actif (min) au-delà duquel l'allure observée est jugée pleinement
 * fiable. Le fondu WARMUP → CONFIDENT (5 → 20 min) évite la bascule brutale
 * d'une estimation « prior » (barème pur) à « observée » — un saut visible
 * à l'écran serait déroutant pour le randonneur.
 */
export const ETA_CONFIDENT_MIN = 20;

/** Borne basse du facteur personnel (marcheur très rapide). */
export const ETA_FACTOR_MIN = 0.4;

/**
 * Borne haute du facteur personnel. Protège des arrêts prolongés non mis en
 * pause (pique-nique, photo, hésitation sur l'itinéraire) : sans ce plafond,
 * le temps actif qui continue de courir ferait exploser le facteur observé
 * et l'ETA deviendrait absurde.
 */
export const ETA_FACTOR_MAX = 3;

/**
 * Constante de temps (min) du lissage exponentiel (EMA) du facteur
 * personnel. Amortit les sauts d'une mise à jour à l'autre (bruit GPS,
 * variations ponctuelles d'allure) sans figer l'estimation trop longtemps.
 */
export const ETA_SMOOTHING_TAU_MIN = 3;

/** État persistant de l'estimateur entre deux mises à jour (lissage). */
export interface EtaState {
  /** Facteur personnel lissé (1 = exactement le barème DIN 33466). */
  smoothedFactor: number;
  /** Temps actif (ms) au dernier lissage — pas de temps de l'EMA. */
  lastActiveMs: number;
  /**
   * Ancre de calibration : abscisse (m) du PREMIER update valide. L'allure
   * observée se mesure sur le tronçon [ancre, position], pas depuis le départ
   * du sentier — un guidage démarré à mi-parcours resterait sinon écrasé au
   * plancher du facteur (quasi aucune distance « parcourue » pour beaucoup de
   * temps actif, ou l'inverse). Null tant qu'aucun update valide n'a eu lieu.
   */
  startAlongM: number | null;
  /**
   * Temps actif (ms) au moment de l'ancre. Une sortie reprise après un kill
   * porte déjà des heures de chrono : seul le temps actif écoulé DEPUIS
   * l'ancre mesure l'allure réellement observée par cette instance.
   */
  startActiveMs: number | null;
}

/** État initial : barème DIN pur, aucun historique de marche, ancre à poser. */
export function initialEtaState(): EtaState {
  return { smoothedFactor: 1, lastActiveMs: 0, startAlongM: null, startActiveMs: null };
}

export interface EtaInput {
  /** Progression le long du tracé, en mètres. */
  alongM: number;
  /** Longueur totale, en mètres (même espace que alongM). */
  totalM: number;
  /** Temps de marche ACTIF écoulé (ms) — pauses exclues. */
  activeMs: number;
  /** Profil altimétrique [distance cumulée, altitude], null si absent. */
  profile: ElevationProfile | null;
}

/**
 * Origine de l'estimation : "prior" = barème DIN pur (aucune confiance dans
 * l'allure observée), "observed" = facteur personnel pleinement fiable,
 * "blended" = fondu entre les deux.
 */
export type EtaBasis = "prior" | "blended" | "observed";

export interface EtaEstimate {
  /** Durée restante estimée, en minutes entières (>= 0). */
  remainingMin: number;
  basis: EtaBasis;
  /** État lissé à réinjecter à l'appel suivant. */
  state: EtaState;
}

/** Borne v dans [min, max]. */
function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** D+/D- du tronçon [startM, endM] du profil, ou nuls sans profil. */
function statsOrZero(
  profile: ElevationProfile | null,
  startM: number,
  endM: number,
): { ascentM: number; descentM: number } {
  return profile ? segmentStats(profile, startM, endM) : { ascentM: 0, descentM: 0 };
}

/** Vrai si `n` est un nombre fini et non négatif (garde des entrées ETA). */
function isFiniteNonNegative(n: number): boolean {
  return Number.isFinite(n) && n >= 0;
}

/**
 * Met à jour l'estimation d'arrivée. PURE : ne mute jamais `state`, renvoie
 * le nouvel état à réinjecter au prochain appel.
 *
 * Algorithme (voir `ETA_*` pour la justification des constantes) :
 * 1. Ancre : le premier update valide fige `startAlongM`/`startActiveMs` —
 *    toute la calibration se fait sur le tronçon et le temps OBSERVÉS depuis
 *    cette ancre (un guidage démarré à mi-parcours ou repris avec un chrono
 *    chargé reste ainsi au barème pur tant que rien n'a été observé).
 * 2. Barème DIN non arrondi du tronçon observé (`behindMin`, ancre → position)
 *    et du tronçon restant (`aheadMin`), D+/D− via `segmentStats` (0 partout
 *    sans profil → le barème dégénère en 4 km/h à plat).
 * 3. `kRaw` : ratio temps actif observé / barème du tronçon observé, borné
 *    [ETA_FACTOR_MIN, ETA_FACTOR_MAX] — un `behindMin` quasi nul rendrait ce
 *    ratio incalculable ou aberrant, d'où le repli à 1.
 * 4. `w` : confiance dans `kRaw`, fondue entre `ETA_WARMUP_MIN` et
 *    `ETA_CONFIDENT_MIN` de temps actif OBSERVÉ (depuis l'ancre).
 * 5. Lissage temporel (EMA, `ETA_SMOOTHING_TAU_MIN`) du facteur cible vers
 *    l'état précédent, au pas de temps actif écoulé depuis le dernier appel.
 * 6. `remainingMin = round(facteur lissé × aheadMin)`.
 *
 * Entrées non finies ou négatives (`alongM`, `totalM`, `activeMs`) :
 * l'allure observée n'a aucun sens (position ou horloge corrompues côté
 * appelant), on retombe sur le barème DIN pur (facteur 1, non lissé) sans
 * toucher à l'état (l'ancre ne se pose pas) — jamais de NaN en sortie.
 */
export function updateEta(state: EtaState, input: EtaInput): EtaEstimate {
  const { alongM, totalM, activeMs, profile } = input;

  const inputsValid =
    isFiniteNonNegative(alongM) && isFiniteNonNegative(totalM) && isFiniteNonNegative(activeMs);

  if (!inputsValid) {
    // Repli barème plat, sans profil : les entrées sont déjà corrompues,
    // inutile de leur faire porter aussi la complexité du relief.
    const safeAlongM = isFiniteNonNegative(alongM) ? alongM : 0;
    const safeTotalM = isFiniteNonNegative(totalM) ? totalM : safeAlongM;
    const remainingM = Math.max(0, safeTotalM - safeAlongM);
    return {
      remainingMin: Math.round(dinDurationMinExact(remainingM, 0, 0)),
      basis: "prior",
      state, // état inchangé : aucune observation exploitable à lisser.
    };
  }

  // Pose de l'ancre au premier update valide (voir EtaState.startAlongM).
  const startAlongM = state.startAlongM ?? alongM;
  const startActiveMs = state.startActiveMs ?? activeMs;

  const remainingM = Math.max(0, totalM - alongM);
  // Temps et distance réellement observés par CETTE instance de guidage.
  // Max(0, ...) : un recul GPS sous l'ancre ou une horloge qui rétrograde ne
  // doivent produire ni barème ni temps négatifs.
  const observedM = Math.max(0, alongM - startAlongM);
  const observedActiveMin = Math.max(0, activeMs - startActiveMs) / 60_000;

  const { ascentM: behindAscentM, descentM: behindDescentM } = statsOrZero(
    profile,
    startAlongM,
    alongM,
  );
  const behindMin = dinDurationMinExact(observedM, behindAscentM, behindDescentM);
  const { ascentM: aheadAscentM, descentM: aheadDescentM } = statsOrZero(
    profile,
    alongM,
    totalM,
  );
  const aheadMin = dinDurationMinExact(remainingM, aheadAscentM, aheadDescentM);

  // En dessous d'une demi-minute de barème, le ratio allure/barème n'est pas
  // fiable (division quasi par zéro) : on part du principe neutre kRaw = 1.
  const kRaw =
    behindMin > 0.5
      ? clamp(observedActiveMin / behindMin, ETA_FACTOR_MIN, ETA_FACTOR_MAX)
      : 1;

  const w = clamp(
    (observedActiveMin - ETA_WARMUP_MIN) / (ETA_CONFIDENT_MIN - ETA_WARMUP_MIN),
    0,
    1,
  );
  const kTarget = 1 + w * (kRaw - 1);

  const dtActiveMin = Math.max(0, (activeMs - state.lastActiveMs) / 60_000);
  const alpha = 1 - Math.exp(-dtActiveMin / ETA_SMOOTHING_TAU_MIN);
  const smoothedFactor = state.smoothedFactor + alpha * (kTarget - state.smoothedFactor);

  const basis: EtaBasis = w === 0 ? "prior" : w === 1 ? "observed" : "blended";

  return {
    // Max(0, ...) : garde-fou de l'invariant documenté sur EtaEstimate, pas
    // un cas qui devrait survenir (smoothedFactor et aheadMin restent >= 0
    // par construction).
    remainingMin: Math.max(0, Math.round(smoothedFactor * aheadMin)),
    basis,
    state: { smoothedFactor, lastActiveMs: activeMs, startAlongM, startActiveMs },
  };
}
