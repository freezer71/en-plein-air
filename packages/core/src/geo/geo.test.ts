import { describe, expect, it } from "vitest";
import {
  angleDelta,
  bearing,
  elevationAtM,
  formatPlaceContext,
  headingRelativeBearing,
  haversineDistance,
  projectOnSegment,
  toLocalXY,
} from "./index";

// Points de référence réels : gare de Chamonix et sommet du mont Blanc.
const chamonix = { lat: 45.9237, lng: 6.8694 };
const montBlanc = { lat: 45.8326, lng: 6.8652 };

describe("haversineDistance", () => {
  it("retourne 0 pour un point identique", () => {
    expect(haversineDistance(chamonix, chamonix)).toBe(0);
  });

  it("donne ~10,1 km entre Chamonix et le mont Blanc", () => {
    const d = haversineDistance(chamonix, montBlanc);
    expect(d).toBeGreaterThan(10_000);
    expect(d).toBeLessThan(10_300);
  });

  it("est symétrique", () => {
    expect(haversineDistance(chamonix, montBlanc)).toBeCloseTo(
      haversineDistance(montBlanc, chamonix),
      6,
    );
  });
});

describe("bearing", () => {
  it("pointe plein nord pour un déplacement en latitude", () => {
    const b = bearing({ lat: 45, lng: 6 }, { lat: 46, lng: 6 });
    expect(b).toBeCloseTo(0, 5);
  });

  it("pointe vers l'est le long d'un parallèle", () => {
    const b = bearing({ lat: 45, lng: 6 }, { lat: 45, lng: 7 });
    expect(b).toBeGreaterThan(89);
    expect(b).toBeLessThan(91);
  });

  it("le mont Blanc est quasiment plein sud depuis Chamonix", () => {
    const b = bearing(chamonix, montBlanc);
    expect(b).toBeGreaterThan(178);
    expect(b).toBeLessThan(184);
  });
});

describe("toLocalXY", () => {
  it("place l'origine en (0,0)", () => {
    const { x, y } = toLocalXY(chamonix, chamonix);
    expect(x).toBe(0);
    expect(y).toBe(0);
  });

  it("préserve les distances par rapport à haversine (< 0,1 %)", () => {
    const p = toLocalXY(chamonix, montBlanc);
    const planar = Math.hypot(p.x, p.y);
    const geodesic = haversineDistance(chamonix, montBlanc);
    expect(Math.abs(planar - geodesic) / geodesic).toBeLessThan(0.001);
  });
});

describe("projectOnSegment", () => {
  const a = { x: 0, y: 0 };
  const b = { x: 100, y: 0 };

  it("projette au milieu du segment", () => {
    const r = projectOnSegment({ x: 50, y: 30 }, a, b);
    expect(r.point).toEqual({ x: 50, y: 0 });
    expect(r.distance).toBe(30);
    expect(r.t).toBe(0.5);
  });

  it("borne la projection aux extrémités", () => {
    const before = projectOnSegment({ x: -20, y: 10 }, a, b);
    expect(before.t).toBe(0);
    expect(before.point).toEqual(a);
    const after = projectOnSegment({ x: 150, y: 0 }, a, b);
    expect(after.t).toBe(1);
    expect(after.point).toEqual(b);
  });

  it("gère un segment dégénéré (a = b)", () => {
    const r = projectOnSegment({ x: 3, y: 4 }, a, a);
    expect(r.distance).toBe(5);
    expect(r.t).toBe(0);
  });
});

describe("angleDelta", () => {
  it("retourne le plus court chemin angulaire", () => {
    expect(angleDelta(350, 10)).toBe(20);
    expect(angleDelta(10, 350)).toBe(-20);
    expect(angleDelta(0, 180)).toBe(180);
    expect(angleDelta(90, 90)).toBe(0);
  });
});

describe("elevationAtM", () => {
  const profile: [number, number][] = [
    [0, 1000],
    [1000, 1200],
    [2000, 1100],
  ];

  it("interpole linéairement entre deux points du profil", () => {
    expect(elevationAtM(profile, 500)).toBe(1100);
    expect(elevationAtM(profile, 1500)).toBe(1150);
  });

  it("borne aux extrémités", () => {
    expect(elevationAtM(profile, -50)).toBe(1000);
    expect(elevationAtM(profile, 99999)).toBe(1100);
  });

  it("retourne null sur profil vide", () => {
    expect(elevationAtM([], 100)).toBeNull();
  });
});

describe("headingRelativeBearing", () => {
  it("soustrait le cap du téléphone au cap cible, normalisé [0, 360)", () => {
    expect(headingRelativeBearing(90, 0)).toBe(90);
    expect(headingRelativeBearing(90, 90)).toBe(0);
    // Cible au nord, téléphone vers l'est → la flèche pointe à gauche (270°).
    expect(headingRelativeBearing(0, 90)).toBe(270);
    expect(headingRelativeBearing(350, 10)).toBe(340);
  });
});

describe("formatPlaceContext", () => {
  it("remplace un code de département nu par son nom", () => {
    expect(formatPlaceContext("74")).toBe("Haute-Savoie");
    expect(formatPlaceContext("2A")).toBe("Corse-du-Sud");
  });

  it("remplace le code en fin de contexte composé", () => {
    expect(formatPlaceContext("Dieulefit, 26")).toBe("Dieulefit, Drôme");
    expect(formatPlaceContext("Le Morne-Rouge, 972")).toBe("Le Morne-Rouge, Martinique");
  });

  it("laisse intacts les segments inconnus et gère l'absence", () => {
    expect(formatPlaceContext("Vallée de l'Arve")).toBe("Vallée de l'Arve");
    expect(formatPlaceContext(null)).toBeNull();
    expect(formatPlaceContext(undefined)).toBeNull();
  });
});
