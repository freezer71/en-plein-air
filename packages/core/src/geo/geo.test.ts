import { describe, expect, it } from "vitest";
import {
  angleDelta,
  bearing,
  boundsContainPoint,
  coarseLatLng,
  elevationAtM,
  formatPlaceContext,
  headingRelativeBearing,
  haversineDistance,
  multiPolygonBounds,
  pointAtDistanceM,
  pointInMultiPolygon,
  polylineCumulativeM,
  projectOnSegment,
  quantizeHeading,
  toLocalXY,
  toPolyline,
} from "./index";

// Points de référence réels : gare de Chamonix et sommet du mont Blanc.
const chamonix = { lat: 45.9237, lng: 6.8694 };
const montBlanc = { lat: 45.8326, lng: 6.8652 };

describe("coarseLatLng", () => {
  it("arrondit au centième de degré", () => {
    expect(coarseLatLng({ lat: 45.923712, lng: 6.869433 })).toEqual({
      lat: 45.92,
      lng: 6.87,
    });
  });

  it("ne laisse jamais plus de deux décimales, quel que soit le point", () => {
    for (const p of [
      { lat: 45.923712, lng: 6.869433 },
      { lat: -0.000049, lng: 179.999951 },
      { lat: 48.856614, lng: 2.352222 },
    ]) {
      const arrondi = coarseLatLng(p);
      expect(arrondi.lat).toBeCloseTo(Number(arrondi.lat.toFixed(2)), 10);
      expect(arrondi.lng).toBeCloseTo(Number(arrondi.lng.toFixed(2)), 10);
    }
  });

  it("reste à moins de 700 m du point d'origine", () => {
    const p = { lat: 45.929999, lng: 6.874999 };
    expect(haversineDistance(p, coarseLatLng(p))).toBeLessThan(700);
  });
});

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

describe("quantizeHeading", () => {
  it("adopte le premier cap quand il n'y a pas de précédent", () => {
    expect(quantizeHeading(null, 123.4)).toBe(123.4);
  });

  it("conserve le cap précédent, à l'identique, sous le pas", () => {
    const prev = 120;
    expect(quantizeHeading(prev, 121)).toBe(prev);
    expect(quantizeHeading(prev, 118.5)).toBe(prev);
  });

  it("adopte le nouveau cap dès que le pas est atteint", () => {
    expect(quantizeHeading(120, 123)).toBe(123);
    expect(quantizeHeading(120, 117)).toBe(117);
    expect(quantizeHeading(120, 200)).toBe(200);
  });

  it("raisonne en écart angulaire, y compris au passage par le nord", () => {
    // 359 → 1 : 2° d'écart réel, à ignorer malgré le saut numérique de 358.
    expect(quantizeHeading(359, 1)).toBe(359);
    expect(quantizeHeading(359, 5)).toBe(5);
  });

  it("accepte un pas personnalisé", () => {
    expect(quantizeHeading(100, 105, 10)).toBe(100);
    expect(quantizeHeading(100, 111, 10)).toBe(111);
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
    expect(pointInMultiPolygon(chamonix, valleeChamonix)).toBe(true);
    expect(pointInMultiPolygon(montBlanc, valleeChamonix)).toBe(false);
    // Les Praz, au cœur du trou.
    expect(pointInMultiPolygon({ lat: 45.935, lng: 6.88 }, valleeChamonix)).toBe(false);
  });
});

describe("multiPolygonBounds", () => {
  it("encadre un carré simple", () => {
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
    expect(multiPolygonBounds(carre)).toEqual({
      west: 0,
      south: 0,
      east: 10,
      north: 10,
    });
  });

  it("prend l'union des polygones disjoints", () => {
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
    expect(multiPolygonBounds(deuxPolygones)).toEqual({
      west: 0,
      south: 0,
      east: 6,
      north: 6,
    });
  });

  it("n'élargit pas l'emprise sur un anneau intérieur", () => {
    // Géométrie volontairement incohérente : le second anneau (un trou, donc
    // censé être inclus dans le premier) déborde largement. L'emprise doit
    // rester celle du seul anneau extérieur.
    const trouDebordant: number[][][][] = [
      [
        [
          [0, 0],
          [10, 0],
          [10, 10],
          [0, 10],
          [0, 0],
        ],
        [
          [-100, -100],
          [100, -100],
          [100, 100],
          [-100, 100],
          [-100, -100],
        ],
      ],
    ];
    expect(multiPolygonBounds(trouDebordant)).toEqual({
      west: 0,
      south: 0,
      east: 10,
      north: 10,
    });
  });

  it("retourne null quand il n'y a aucune position", () => {
    expect(multiPolygonBounds([])).toBeNull();
    expect(multiPolygonBounds([[]])).toBeNull();
    expect(multiPolygonBounds([[[]]])).toBeNull();
  });
});

describe("boundsContainPoint", () => {
  const bounds = { west: 6.83, south: 45.9, east: 6.91, north: 45.95 };

  it("accepte un point intérieur", () => {
    expect(boundsContainPoint(bounds, chamonix)).toBe(true);
  });

  it("rejette un point extérieur, en latitude comme en longitude", () => {
    expect(boundsContainPoint(bounds, montBlanc)).toBe(false);
    expect(boundsContainPoint(bounds, { lat: 45.92, lng: 7.2 })).toBe(false);
  });

  it("inclut les bornes", () => {
    expect(boundsContainPoint(bounds, { lat: 45.9, lng: 6.83 })).toBe(true);
    expect(boundsContainPoint(bounds, { lat: 45.95, lng: 6.91 })).toBe(true);
  });
});

describe("multiPolygonBounds et pointInMultiPolygon", () => {
  it("l'emprise est un pré-filtre : nécessaire mais pas suffisant", () => {
    const bounds = multiPolygonBounds(valleeChamonix)!;
    // Tout point du polygone est dans l'emprise…
    expect(pointInMultiPolygon(chamonix, valleeChamonix)).toBe(true);
    expect(boundsContainPoint(bounds, chamonix)).toBe(true);
    // …et un point hors emprise est forcément hors polygone.
    expect(boundsContainPoint(bounds, montBlanc)).toBe(false);
    expect(pointInMultiPolygon(montBlanc, valleeChamonix)).toBe(false);
    // Mais l'inverse est faux : les Praz, dans l'emprise et dans le trou.
    const praz = { lat: 45.935, lng: 6.88 };
    expect(boundsContainPoint(bounds, praz)).toBe(true);
    expect(pointInMultiPolygon(praz, valleeChamonix)).toBe(false);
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
