import { describe, expect, it } from "vitest";
import {
  angleDelta,
  bearing,
  elevationAtM,
  formatPlaceContext,
  headingRelativeBearing,
  haversineDistance,
  pointAtDistanceM,
  pointInMultiPolygon,
  polylineCumulativeM,
  projectOnSegment,
  toLocalXY,
  toPolyline,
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

describe("polylineCumulativeM", () => {
  it("retourne [] pour une polyligne vide et [0] pour un point unique", () => {
    expect(polylineCumulativeM([])).toEqual([]);
    expect(polylineCumulativeM([{ lat: 45, lng: 6 }])).toEqual([0]);
  });

  it("cumule les distances haversine, dernier élément = longueur totale", () => {
    const line = [
      { lat: 45, lng: 6 },
      { lat: 45, lng: 6.01 },
      { lat: 45, lng: 6.02 },
    ];
    const cum = polylineCumulativeM(line);
    expect(cum.length).toBe(3);
    expect(cum[0]).toBe(0);
    // Deux segments égaux le long d'un parallèle.
    expect(cum[2]).toBeCloseTo(2 * cum[1]!, 3);
    expect(cum[2]).toBeCloseTo(haversineDistance(line[0]!, line[2]!), 3);
  });
});

describe("pointAtDistanceM", () => {
  const line = [
    { lat: 45, lng: 6 },
    { lat: 45, lng: 6.02 },
  ];
  const total = haversineDistance(line[0]!, line[1]!);

  it("retourne null sur polyligne vide", () => {
    expect(pointAtDistanceM([], 100)).toBeNull();
  });

  it("borne aux extrémités", () => {
    expect(pointAtDistanceM(line, -5)).toEqual({ lat: 45, lng: 6 });
    expect(pointAtDistanceM(line, total + 100)).toEqual({ lat: 45, lng: 6.02 });
  });

  it("interpole linéairement au milieu du segment", () => {
    const mid = pointAtDistanceM(line, total / 2)!;
    expect(mid.lng).toBeCloseTo(6.01, 4);
    expect(mid.lat).toBeCloseTo(45, 6);
  });
});

describe("toPolyline", () => {
  it("aplatit les brins d'un MultiLineString en inversant lng/lat", () => {
    expect(
      toPolyline({
        type: "MultiLineString",
        coordinates: [
          [
            [6.8694, 45.9237],
            [6.87, 45.93],
          ],
          [[6.8652, 45.8326]],
        ],
      }),
    ).toEqual([
      { lat: 45.9237, lng: 6.8694 },
      { lat: 45.93, lng: 6.87 },
      { lat: 45.8326, lng: 6.8652 },
    ]);
  });

  it("retourne [] sur un type inattendu ou une entrée absente", () => {
    expect(toPolyline({ type: "LineString", coordinates: [[6, 45]] })).toEqual([]);
    expect(toPolyline(null)).toEqual([]);
    expect(toPolyline(undefined)).toEqual([]);
  });

  it("retourne [] quand les coordonnées sont vides ou absentes", () => {
    expect(toPolyline({ type: "MultiLineString", coordinates: [] })).toEqual([]);
    expect(toPolyline({ type: "MultiLineString" })).toEqual([]);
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

describe("pointInMultiPolygon", () => {
  // Carré [0,0]-[10,10] en positions GeoJSON [lng, lat].
  const carre: number[][][][] = [
    [
      [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
        [0, 0],
      ],
    ],
  ];

  it("détecte un point clairement à l'intérieur", () => {
    expect(pointInMultiPolygon({ lat: 5, lng: 5 }, carre)).toBe(true);
  });

  it("rejette un point clairement à l'extérieur", () => {
    expect(pointInMultiPolygon({ lat: 5, lng: 20 }, carre)).toBe(false);
    expect(pointInMultiPolygon({ lat: -5, lng: 5 }, carre)).toBe(false);
  });

  it("respecte l'ordre lng/lat de GeoJSON", () => {
    // Carré étroit en longitude, large en latitude : n'inclut (lat 8, lng 1)
    // que si les positions sont bien lues comme [lng, lat].
    const rectangle: number[][][][] = [
      [
        [
          [0, 0],
          [2, 0],
          [2, 10],
          [0, 10],
          [0, 0],
        ],
      ],
    ];
    expect(pointInMultiPolygon({ lat: 8, lng: 1 }, rectangle)).toBe(true);
    expect(pointInMultiPolygon({ lat: 1, lng: 8 }, rectangle)).toBe(false);
  });

  it("exclut un point situé dans un trou (anneau intérieur)", () => {
    const avecTrou: number[][][][] = [
      [
        [
          [0, 0],
          [10, 0],
          [10, 10],
          [0, 10],
          [0, 0],
        ],
        [
          [4, 4],
          [6, 4],
          [6, 6],
          [4, 6],
          [4, 4],
        ],
      ],
    ];
    expect(pointInMultiPolygon({ lat: 5, lng: 5 }, avecTrou)).toBe(false);
    // Toujours dedans entre l'anneau extérieur et le trou.
    expect(pointInMultiPolygon({ lat: 2, lng: 2 }, avecTrou)).toBe(true);
  });

  it("accepte un point dans le second polygone d'un MultiPolygon disjoint", () => {
    const deuxPolygones: number[][][][] = [
      [
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
          [0, 0],
        ],
      ],
      [
        [
          [5, 5],
          [6, 5],
          [6, 6],
          [5, 6],
          [5, 5],
        ],
      ],
    ];
    expect(pointInMultiPolygon({ lat: 5.5, lng: 5.5 }, deuxPolygones)).toBe(true);
    expect(pointInMultiPolygon({ lat: 0.5, lng: 0.5 }, deuxPolygones)).toBe(true);
    // Entre les deux polygones : dehors.
    expect(pointInMultiPolygon({ lat: 3, lng: 3 }, deuxPolygones)).toBe(false);
  });

  it("retourne false sur entrées dégénérées sans lever", () => {
    expect(pointInMultiPolygon(chamonix, [])).toBe(false);
    expect(pointInMultiPolygon(chamonix, [[]])).toBe(false);
    expect(
      pointInMultiPolygon(chamonix, [
        [
          [
            [6.8, 45.9],
            [6.9, 45.9],
          ],
        ],
      ]),
    ).toBe(false);
  });

  it("situe Chamonix dans une emprise réaliste, le mont Blanc hors emprise", () => {
    // Emprise grossière du fond de vallée de Chamonix (lng 6.83–6.91,
    // lat 45.90–45.95), amputée d'un trou autour des Praz.
    const valleeChamonix: number[][][][] = [
      [
        [
          [6.83, 45.9],
          [6.91, 45.9],
          [6.91, 45.95],
          [6.83, 45.95],
          [6.83, 45.9],
        ],
        [
          [6.87, 45.93],
          [6.89, 45.93],
          [6.89, 45.94],
          [6.87, 45.94],
          [6.87, 45.93],
        ],
      ],
    ];
    expect(pointInMultiPolygon(chamonix, valleeChamonix)).toBe(true);
    expect(pointInMultiPolygon(montBlanc, valleeChamonix)).toBe(false);
    // Les Praz, au cœur du trou.
    expect(pointInMultiPolygon({ lat: 45.935, lng: 6.88 }, valleeChamonix)).toBe(false);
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
