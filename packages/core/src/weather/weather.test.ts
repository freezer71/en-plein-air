import { describe, expect, it } from "vitest";
import { UI_ICONS } from "../icons/index";
import {
  buildHourlyChartModel,
  daylightLeftMin,
  latestDeparture,
  nextWeatherChange,
  scoreDays,
  weatherCodeInfo,
  type DailyOutlook,
  type HourlyPoint,
} from "./index";

function hour(time: string, overrides: Partial<HourlyPoint> = {}): HourlyPoint {
  return {
    time,
    temperatureC: 18,
    precipitationMm: 0,
    precipitationProbability: 5,
    windSpeedKmh: 10,
    weatherCode: 1,
    ...overrides,
  };
}

function day(overrides: Partial<DailyOutlook> = {}): DailyOutlook {
  return {
    date: "2026-07-10",
    weatherCode: 1,
    temperatureMinC: 10,
    temperatureMaxC: 22,
    precipitationMm: 0,
    precipitationProbability: 5,
    windSpeedMaxKmh: 10,
    sunrise: "2026-07-10T05:58",
    sunset: "2026-07-10T21:28",
    ...overrides,
  };
}

describe("scoreDays", () => {
  it("note une belle journée calme proche de 1", () => {
    const s = scoreDays([day()])[0]!;
    expect(s.score).toBeGreaterThanOrEqual(0.9);
    expect(s.label).toBe("ideal");
    expect(s.date).toBe("2026-07-10");
  });

  it("écrase la note d'une journée d'orage", () => {
    const s = scoreDays([
      day({ weatherCode: 95, precipitationProbability: 80, precipitationMm: 15 }),
    ])[0]!;
    expect(s.score).toBeLessThanOrEqual(0.2);
    expect(s.label).toBe("defavorable");
  });

  it("ordonne beau > venté > orageux", () => {
    const scores = scoreDays([
      day(),
      day({ windSpeedMaxKmh: 60 }),
      day({ weatherCode: 95, precipitationProbability: 90, precipitationMm: 20 }),
    ]);
    const [beau, vente, orage] = [scores[0]!, scores[1]!, scores[2]!];
    expect(beau.score).toBeGreaterThan(vente.score);
    expect(vente.score).toBeGreaterThan(orage.score);
  });

  it("pénalise la probabilité de pluie de façon monotone", () => {
    const scores = scoreDays([
      day({ precipitationProbability: 20 }),
      day({ precipitationProbability: 70 }),
    ]);
    expect(scores[0]!.score).toBeGreaterThan(scores[1]!.score);
  });

  it("borne les scores dans [0, 1]", () => {
    const scores = scoreDays([
      day({
        weatherCode: 99,
        precipitationProbability: 100,
        precipitationMm: 80,
        windSpeedMaxKmh: 120,
        temperatureMaxC: -5,
      }),
      day({ precipitationProbability: 0, windSpeedMaxKmh: 0 }),
    ]);
    for (const s of scores) {
      expect(s.score).toBeGreaterThanOrEqual(0);
      expect(s.score).toBeLessThanOrEqual(1);
    }
  });
});

describe("nextWeatherChange", () => {
  it("détecte le début de pluie (probabilité ou quantité)", () => {
    const change = nextWeatherChange([
      hour("2026-07-11T12:00"),
      hour("2026-07-11T13:00"),
      hour("2026-07-11T14:00", { precipitationProbability: 65 }),
    ]);
    expect(change).toEqual({ kind: "rain", time: "2026-07-11T14:00" });

    const byAmount = nextWeatherChange([
      hour("2026-07-11T12:00"),
      hour("2026-07-11T13:00", { precipitationMm: 0.6 }),
    ]);
    expect(byAmount).toEqual({ kind: "rain", time: "2026-07-11T13:00" });
  });

  it("détecte l'orage, prioritaire sur la pluie à la même heure", () => {
    const change = nextWeatherChange([
      hour("2026-07-11T12:00"),
      hour("2026-07-11T15:00", {
        weatherCode: 95,
        precipitationProbability: 90,
        precipitationMm: 4,
      }),
    ]);
    expect(change).toEqual({ kind: "storm", time: "2026-07-11T15:00" });
  });

  it("signale le premier changement chronologique (pluie avant orage)", () => {
    const change = nextWeatherChange([
      hour("2026-07-11T12:00"),
      hour("2026-07-11T14:00", { precipitationProbability: 70 }),
      hour("2026-07-11T16:00", { weatherCode: 96 }),
    ]);
    expect(change).toEqual({ kind: "rain", time: "2026-07-11T14:00" });
  });

  it("détecte le vent fort", () => {
    const change = nextWeatherChange([
      hour("2026-07-11T12:00"),
      hour("2026-07-11T13:00", { windSpeedKmh: 48 }),
    ]);
    expect(change).toEqual({ kind: "strong_wind", time: "2026-07-11T13:00" });
  });

  it("détecte le retour au sec quand il pleut déjà", () => {
    const change = nextWeatherChange([
      hour("2026-07-11T12:00", { precipitationProbability: 80, precipitationMm: 2 }),
      hour("2026-07-11T13:00", { precipitationProbability: 70, precipitationMm: 1 }),
      hour("2026-07-11T14:00"),
    ]);
    expect(change).toEqual({ kind: "clearing", time: "2026-07-11T14:00" });
  });

  it("retourne null quand rien ne change", () => {
    expect(
      nextWeatherChange([hour("2026-07-11T12:00"), hour("2026-07-11T13:00")]),
    ).toBeNull();
    expect(nextWeatherChange([])).toBeNull();
  });
});

describe("buildHourlyChartModel", () => {
  const points = [
    hour("2026-07-11T12:00", { temperatureC: 18 }),
    hour("2026-07-11T13:00", { temperatureC: 22, precipitationMm: 2 }),
    hour("2026-07-11T14:00", { temperatureC: 20, precipitationMm: 1 }),
    hour("2026-07-11T15:00", { temperatureC: 19 }),
  ];

  it("trace la courbe d'un bord à l'autre de la zone utile", () => {
    const m = buildHourlyChartModel(points)!;
    expect(m.curvePath.startsWith(`M${34},`)).toBe(true);
    expect(m.curvePath).toContain(`L${720 - 10},`);
    // 4 points → M + 3 L.
    expect(m.curvePath.match(/L/g)).toHaveLength(3);
  });

  it("borne les températures aux entiers englobants", () => {
    const m = buildHourlyChartModel(points)!;
    expect(m.tMin).toBe(18);
    expect(m.tMax).toBe(22);
    // Le max est plus haut (y plus petit) que le min.
    expect(m.yTMax).toBeLessThan(m.yTMin);
  });

  it("ne dessine des barres que pour les heures pluvieuses, normalisées au max", () => {
    const m = buildHourlyChartModel(points)!;
    expect(m.bars).toHaveLength(2);
    const [big, small] = [m.bars[0]!, m.bars[1]!];
    expect(big.height).toBeGreaterThan(small.height);
    // La plus grosse barre atteint la hauteur maximale configurée (32).
    expect(big.height).toBeCloseTo(32, 5);
    for (const b of m.bars) {
      expect(b.y + b.height).toBeCloseTo(158, 5);
    }
  });

  it("étiquette un point sur trois", () => {
    const m = buildHourlyChartModel(points)!;
    expect(m.labels).toHaveLength(2); // indices 0 et 3
    expect(m.labels[0]).toMatchObject({ hour: "12 h", temp: 18 });
    expect(m.labels[1]).toMatchObject({ hour: "15 h", temp: 19 });
  });

  it("retourne null sous deux points", () => {
    expect(buildHourlyChartModel([])).toBeNull();
    expect(buildHourlyChartModel([hour("2026-07-11T12:00")])).toBeNull();
  });
});

describe("daylightLeftMin", () => {
  it("compte les minutes jusqu'au coucher du soleil", () => {
    expect(daylightLeftMin("2026-07-11T19:17", "2026-07-11T21:22")).toBe(125);
  });

  it("retourne 0 quand la nuit est tombée", () => {
    expect(daylightLeftMin("2026-07-11T22:00", "2026-07-11T21:22")).toBe(0);
  });

  it("retourne 0 avant l'aube quand le lever est fourni", () => {
    expect(
      daylightLeftMin("2026-07-11T03:12", "2026-07-11T21:22", "2026-07-11T05:52"),
    ).toBe(0);
    // Après le lever, le décompte normal reprend.
    expect(
      daylightLeftMin("2026-07-11T06:00", "2026-07-11T21:22", "2026-07-11T05:52"),
    ).toBe(922);
  });

  it("retourne null sur entrées invalides", () => {
    expect(daylightLeftMin("n'importe quoi", "2026-07-11T21:22")).toBeNull();
    expect(daylightLeftMin("2026-07-11T19:17", "")).toBeNull();
  });
});

describe("weatherCodeInfo", () => {
  it("condense la nomenclature WMO en icône + libellé", () => {
    expect(weatherCodeInfo(0)).toEqual({ icon: "soleil", label: "Ciel clair" });
    expect(weatherCodeInfo(3)).toEqual({ icon: "couvert", label: "Couvert" });
    expect(weatherCodeInfo(61)).toEqual({ icon: "pluie", label: "Pluie" });
    expect(weatherCodeInfo(96)).toEqual({ icon: "orage", label: "Orage" });
  });

  it("ne renvoie que des icônes présentes au registre partagé", () => {
    for (const code of [0, 1, 2, 3, 45, 48, 51, 57, 61, 67, 71, 77, 80, 82, 85, 86, 95, 99]) {
      expect(UI_ICONS[weatherCodeInfo(code).icon], String(code)).toBeDefined();
    }
  });
});

describe("latestDeparture", () => {
  it("recule du coucher de soleil de la durée et de la marge", () => {
    // 21:28 − 1 h 30 − 60 min de marge = 18:58.
    expect(latestDeparture(90, "2026-07-10T21:28", 60)).toBe("18:58");
  });

  it("applique 60 min de marge par défaut", () => {
    expect(latestDeparture(90, "2026-07-10T21:28")).toBe("18:58");
  });

  it("retourne null quand la sortie ne tient pas dans la journée", () => {
    // 26 h de marche : impossible de finir avant la nuit en partant le jour même.
    expect(latestDeparture(1560, "2026-07-10T18:00", 60)).toBeNull();
  });

  it("retourne null sur une durée ou un coucher de soleil invalides", () => {
    expect(latestDeparture(0, "2026-07-10T21:28")).toBeNull();
    expect(latestDeparture(90, "pas-une-date")).toBeNull();
  });
});
