import { describe, expect, it } from "vitest";
import type { LatLng } from "../geo/index";
import { TrackMatcher } from "./track-matcher";

// Construit un point à (dx, dy) mètres d'une origine (est = x, nord = y).
const EARTH_RADIUS_M = 6_371_008.8;
const DEG = Math.PI / 180;
function pointAt(origin: LatLng, dx: number, dy: number): LatLng {
  return {
    lat: origin.lat + dy / EARTH_RADIUS_M / DEG,
    lng: origin.lng + dx / (EARTH_RADIUS_M * Math.cos(origin.lat * DEG)) / DEG,
  };
}

const START: LatLng = { lat: 45.9237, lng: 6.8694 };

// Tracé en épingle à cheveux : 1 000 m vers l'est, 40 m vers le nord,
// puis 1 000 m retour vers l'ouest. Les deux branches ne sont distantes
// que de 40 m — le piège classique des lacets de montagne.
const HAIRPIN: LatLng[] = [
  pointAt(START, 0, 0),
  pointAt(START, 1000, 0),
  pointAt(START, 1000, 40),
  pointAt(START, 0, 40),
];

function fix(dx: number, dy: number, timestamp = 0, accuracy = 5) {
  const p = pointAt(START, dx, dy);
  return { lat: p.lat, lng: p.lng, timestamp, accuracy };
}

describe("TrackMatcher — construction", () => {
  it("refuse un tracé vide", () => {
    expect(() => new TrackMatcher([])).toThrow(
      "un tracé doit contenir au moins deux points",
    );
  });

  it("refuse un tracé à un seul point", () => {
    expect(() => new TrackMatcher([pointAt(START, 0, 0)])).toThrow(
      "un tracé doit contenir au moins deux points",
    );
  });

  it("accepte le minimum de deux points", () => {
    const m = new TrackMatcher([pointAt(START, 0, 0), pointAt(START, 100, 0)]);
    expect(m.totalDistance).toBeGreaterThan(95);
    expect(m.totalDistance).toBeLessThan(105);
  });
});

describe("TrackMatcher — segments de longueur nulle", () => {
  // Points consécutifs confondus (fréquent dans les traces GPX brutes :
  // fixes GPS répétés à l'arrêt). Ne doit ni diviser par zéro ni boucler.
  const withDupes: LatLng[] = [
    pointAt(START, 0, 0),
    pointAt(START, 0, 0), // doublon exact → segment de longueur nulle
    pointAt(START, 500, 0),
    pointAt(START, 500, 0), // doublon exact au milieu
    pointAt(START, 1000, 0),
  ];

  it("ignore les doublons dans la longueur totale", () => {
    const m = new TrackMatcher(withDupes);
    expect(m.totalDistance).toBeGreaterThan(995);
    expect(m.totalDistance).toBeLessThan(1005);
  });

  it("produit un état de guidage cohérent malgré les segments nuls", () => {
    const m = new TrackMatcher(withDupes);
    const s = m.update(fix(250, 3));
    expect(Number.isFinite(s.crossTrackDistance)).toBe(true);
    expect(s.crossTrackDistance).toBeGreaterThan(2);
    expect(s.crossTrackDistance).toBeLessThan(4);
    expect(s.remainingDistance).toBeGreaterThan(740);
    expect(s.remainingDistance).toBeLessThan(760);
    expect(Number.isFinite(s.targetBearing)).toBe(true);
  });

  it("gère un fix pile sur un point dupliqué", () => {
    const m = new TrackMatcher(withDupes);
    const s = m.update(fix(500, 0));
    expect(Number.isFinite(s.remainingDistance)).toBe(true);
    expect(s.remainingDistance).toBeGreaterThan(495);
    expect(s.remainingDistance).toBeLessThan(505);
  });
});

describe("TrackMatcher — distances", () => {
  it("calcule la longueur totale du tracé", () => {
    const m = new TrackMatcher(HAIRPIN);
    expect(m.totalDistance).toBeGreaterThan(2035);
    expect(m.totalDistance).toBeLessThan(2045);
  });

  it("au départ : sur le tracé, tout le chemin restant, cap du premier segment", () => {
    const m = new TrackMatcher(HAIRPIN);
    const s = m.update(fix(0, 0));
    expect(s.crossTrackDistance).toBeLessThan(1);
    expect(s.remainingDistance).toBeCloseTo(m.totalDistance, -1);
    expect(s.targetBearing).toBeGreaterThan(85);
    expect(s.targetBearing).toBeLessThan(95);
    expect(s.offTrack).toBe(false);
  });

  it("à mi-parcours du premier segment : distance restante et écart cohérents", () => {
    const m = new TrackMatcher(HAIRPIN);
    const s = m.update(fix(500, 5));
    expect(s.crossTrackDistance).toBeGreaterThan(4);
    expect(s.crossTrackDistance).toBeLessThan(6);
    expect(s.remainingDistance).toBeGreaterThan(1530);
    expect(s.remainingDistance).toBeLessThan(1550);
  });

  it("proche de l'arrivée : distance restante quasi nulle", () => {
    const m = new TrackMatcher(HAIRPIN);
    m.update(fix(500, 0, 0));
    m.update(fix(1000, 20, 1000));
    m.update(fix(500, 40, 2000));
    const s = m.update(fix(5, 40, 3000));
    expect(s.remainingDistance).toBeLessThan(15);
  });
});

describe("TrackMatcher — abscisse curviligne (alongDistance)", () => {
  it("vaut environ 0 pour un fix au point de départ", () => {
    const m = new TrackMatcher(HAIRPIN);
    const s = m.update(fix(0, 0));
    expect(s.alongDistance).toBeGreaterThanOrEqual(0);
    expect(s.alongDistance).toBeLessThan(1);
  });

  it("à mi-parcours du premier segment : reflète la distance cumulée parcourue", () => {
    const m = new TrackMatcher(HAIRPIN);
    const s = m.update(fix(500, 5));
    expect(s.alongDistance).toBeGreaterThan(495);
    expect(s.alongDistance).toBeLessThan(505);
  });

  it("sur la branche retour de l'épingle : reflète la branche aval, pas un saut en arrière", () => {
    const m = new TrackMatcher(HAIRPIN);
    m.update(fix(900, 0, 0));
    m.update(fix(1000, 10, 60_000));
    m.update(fix(1000, 35, 120_000));
    const s = m.update(fix(800, 40, 180_000));
    // along ≈ 1000 (aller) + 40 (virage) + 200 (retour) = 1240 m. Un saut en
    // arrière sur l'aller donnerait ≈ 800 m — la marge exclut cette valeur.
    expect(s.alongDistance).toBeGreaterThan(1150);
    expect(s.alongDistance).toBeLessThan(1300);
  });

  it("invariant : alongDistance + remainingDistance == totalDistance, à ε près", () => {
    const m = new TrackMatcher(HAIRPIN);
    const fixes = [
      fix(0, 0, 0),
      fix(500, 5, 1000),
      fix(995, 0, 2000),
      fix(1000, 35, 3000),
      fix(800, 40, 4000),
      fix(5, 40, 5000),
    ];
    for (const f of fixes) {
      const s = m.update(f);
      expect(s.alongDistance + s.remainingDistance).toBeCloseTo(m.totalDistance, 9);
    }
  });
});

describe("TrackMatcher — continuité dans les lacets", () => {
  it("ne saute pas sur la branche retour de l'épingle", () => {
    const m = new TrackMatcher(HAIRPIN);
    m.update(fix(500, 5, 0));
    // À (600, 25) : branche aller à 25 m, branche retour à 15 m seulement.
    // Le plus-proche naïf sauterait sur le retour (restant ≈ 600 m) ; la
    // continuité doit nous garder sur l'aller (restant ≈ 1 440 m).
    const s = m.update(fix(600, 25, 5000));
    expect(s.remainingDistance).toBeGreaterThan(1400);
  });

  it("passe légitimement sur la branche retour en suivant le virage", () => {
    const m = new TrackMatcher(HAIRPIN);
    m.update(fix(900, 0, 0));
    m.update(fix(1000, 10, 60_000));
    m.update(fix(1000, 35, 120_000));
    const s = m.update(fix(800, 40, 180_000));
    // along ≈ 1000 + 40 + 200 → restant ≈ 800 m.
    expect(s.remainingDistance).toBeGreaterThan(780);
    expect(s.remainingDistance).toBeLessThan(830);
  });
});

describe("TrackMatcher — cap à suivre", () => {
  it("la flèche anticipe le virage (lookahead le long du tracé)", () => {
    const m = new TrackMatcher(HAIRPIN);
    const s = m.update(fix(995, 0));
    // À 5 m du virage nord, le point de visée (20 m en aval) est déjà dans
    // la montée : le cap doit avoir tourné nettement vers le nord.
    expect(s.targetBearing).toBeLessThan(45);
  });
});

describe("TrackMatcher — hystérésis d'écart au tracé", () => {
  // Les excursions se font au SUD (y négatif) : le nord de la branche aller
  // est occupé par la branche retour de l'épingle (y = 40), qui est aussi
  // un morceau légitime du tracé.
  it("ne déclenche l'alerte qu'après 15 s au-delà de 50 m", () => {
    const m = new TrackMatcher(HAIRPIN);
    const first = m.update(fix(500, -60, 0));
    expect(first.crossTrackDistance).toBeGreaterThan(55);
    expect(first.offTrack).toBe(false);
    expect(m.update(fix(500, -60, 10_000)).offTrack).toBe(false);
    expect(m.update(fix(500, -60, 16_000)).offTrack).toBe(true);
  });

  it("reste en alerte dans la bande 35-50 m et se réarme sous 35 m", () => {
    const m = new TrackMatcher(HAIRPIN);
    m.update(fix(500, -60, 0));
    m.update(fix(500, -60, 16_000));
    // Bande d'hystérésis : toujours off-track.
    expect(m.update(fix(500, -45, 20_000)).offTrack).toBe(true);
    // Retour franc sous 35 m : alerte levée.
    expect(m.update(fix(500, -30, 25_000)).offTrack).toBe(false);
    // Et une nouvelle excursion repart de zéro (pas d'alerte immédiate).
    expect(m.update(fix(500, -60, 30_000)).offTrack).toBe(false);
  });

  it("un passage bref au-delà de 50 m ne déclenche pas (bruit GPS)", () => {
    const m = new TrackMatcher(HAIRPIN);
    m.update(fix(500, -60, 0));
    m.update(fix(500, -20, 5000));
    expect(m.update(fix(500, -60, 12_000)).offTrack).toBe(false);
  });
});

describe("TrackMatcher — seuils d'écart adaptés à la précision GPS", () => {
  it("ne crie pas à 60 m d'écart quand la précision est de 80 m", () => {
    // Seuil d'entrée effectif : 1,5 × 80 = 120 m. Un écart de 60 m est dans
    // le bruit du fix, même tenu 40 s.
    const m = new TrackMatcher(HAIRPIN);
    expect(m.update(fix(500, -60, 0, 80)).offTrack).toBe(false);
    expect(m.update(fix(500, -60, 20_000, 80)).offTrack).toBe(false);
    expect(m.update(fix(500, -60, 40_000, 80)).offTrack).toBe(false);
  });

  it("ne crie pas non plus à 120 m d'écart quand la précision est de 100 m", () => {
    // Seuil effectif : 150 m.
    const m = new TrackMatcher(HAIRPIN);
    expect(m.update(fix(500, -120, 0, 100)).offTrack).toBe(false);
    expect(m.update(fix(500, -120, 20_000, 100)).offTrack).toBe(false);
    expect(m.update(fix(500, -120, 40_000, 100)).offTrack).toBe(false);
  });

  it("alerte quand même en précision dégradée si l'écart la dépasse", () => {
    // 200 m d'écart pour un seuil de 120 m : le délai de 15 s s'applique
    // toujours, mais l'alerte tombe.
    const m = new TrackMatcher(HAIRPIN);
    expect(m.update(fix(500, -200, 0, 80)).offTrack).toBe(false);
    expect(m.update(fix(500, -200, 15_000, 80)).offTrack).toBe(true);
  });

  it("réévalue le seuil à chaque fix quand la précision se rétablit", () => {
    const m = new TrackMatcher(HAIRPIN);
    // Précision de 80 m : 60 m d'écart n'arme rien.
    expect(m.update(fix(500, -60, 0, 80)).offTrack).toBe(false);
    // Le GPS retrouve 5 m de précision : le même écart repasse le seuil
    // historique de 50 m et arme le compte à rebours.
    expect(m.update(fix(500, -60, 20_000, 5)).offTrack).toBe(false);
    expect(m.update(fix(500, -60, 36_000, 5)).offTrack).toBe(true);
  });

  it("laisse sortir de l'alerte quand la précision se dégrade", () => {
    const m = new TrackMatcher(HAIRPIN);
    m.update(fix(500, -60, 0, 5));
    expect(m.update(fix(500, -60, 16_000, 5)).offTrack).toBe(true);
    // Seuil de sortie effectif : 1,05 × 80 = 84 m. Un écart de 50 m mesuré
    // avec 80 m de précision suffit à lever l'alerte — mieux vaut la lever à
    // tort que la laisser hurler sur du bruit.
    expect(m.update(fix(500, -50, 20_000, 80)).offTrack).toBe(false);
  });

  it("conserve la bande d'hystérésis en précision dégradée", () => {
    const m = new TrackMatcher(HAIRPIN);
    m.update(fix(500, -200, 0, 80));
    expect(m.update(fix(500, -200, 16_000, 80)).offTrack).toBe(true);
    // Bande 84–120 m : l'alerte tient.
    expect(m.update(fix(500, -100, 20_000, 80)).offTrack).toBe(true);
    // Sous 84 m : levée.
    expect(m.update(fix(500, -80, 25_000, 80)).offTrack).toBe(false);
  });
});
