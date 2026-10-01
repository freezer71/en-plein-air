import { describe, expect, it } from "vitest";
import {
  formatClock,
  formatDistanceIn,
  formatDistanceM,
  formatDurationMin,
  formatKgValue,
  formatKmValue,
  formatTimeOfDay,
  formatPlaceFrom,
  formatTrailName,
  isDistanceUnit,
} from "./index";

describe("formatClock", () => {
  it("affiche m:ss sous l'heure", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(65_000)).toBe("1:05");
    expect(formatClock(12 * 60_000 + 5_000)).toBe("12:05");
  });

  it("affiche h:mm:ss au-delà de l'heure", () => {
    expect(formatClock(3_600_000)).toBe("1:00:00");
    expect(formatClock(1 * 3_600_000 + 23 * 60_000 + 45_000)).toBe("1:23:45");
  });

  it("borne les valeurs invalides à 0:00", () => {
    expect(formatClock(-5)).toBe("0:00");
    expect(formatClock(Number.NaN)).toBe("0:00");
  });
});

describe("formatDurationMin", () => {
  it("affiche les petites durées en minutes", () => {
    expect(formatDurationMin(45)).toBe("45 min");
    expect(formatDurationMin(0)).toBe("0 min");
  });

  it("passe en heures avec minutes sur deux chiffres", () => {
    expect(formatDurationMin(63)).toBe("1 h 03");
    expect(formatDurationMin(125)).toBe("2 h 05");
    expect(formatDurationMin(600)).toBe("10 h 00");
  });

  it("borne les valeurs invalides à 0", () => {
    expect(formatDurationMin(-5)).toBe("0 min");
    expect(formatDurationMin(Number.NaN)).toBe("0 min");
  });
});

describe("formatKmValue", () => {
  it("rend une décimale à virgule, sans unité", () => {
    expect(formatKmValue(5159)).toBe("5,2");
    expect(formatKmValue(500)).toBe("0,5");
    expect(formatKmValue(0)).toBe("0,0");
  });

  it("borne les valeurs invalides à 0,0", () => {
    expect(formatKmValue(-12)).toBe("0,0");
    expect(formatKmValue(Number.NaN)).toBe("0,0");
  });
});

describe("formatKgValue", () => {
  it("convertit des grammes en kilogrammes à virgule", () => {
    expect(formatKgValue(1240)).toBe("1,2");
    expect(formatKgValue(750)).toBe("0,8");
  });

  it("borne les valeurs invalides à 0,0", () => {
    expect(formatKgValue(-5)).toBe("0,0");
    expect(formatKgValue(Number.NaN)).toBe("0,0");
  });
});

describe("formatDistanceM", () => {
  it("affiche les petites distances en mètres entiers", () => {
    expect(formatDistanceM(0)).toBe("0 m");
    expect(formatDistanceM(45.4)).toBe("45 m");
    expect(formatDistanceM(999)).toBe("999 m");
  });

  it("passe en kilomètres avec une décimale à virgule française", () => {
    expect(formatDistanceM(1000)).toBe("1,0 km");
    expect(formatDistanceM(1240)).toBe("1,2 km");
    expect(formatDistanceM(9949)).toBe("9,9 km");
  });

  it("arrondit au kilomètre entier à partir de 10 km", () => {
    expect(formatDistanceM(10_000)).toBe("10 km");
    expect(formatDistanceM(16_700)).toBe("17 km");
    expect(formatDistanceM(231_388)).toBe("231 km");
  });

  it("reste cohérent aux bornes d'arrondi m/km et décimale/entier", () => {
    // 999,5 m s'arrondit à 1 000 m : même rendu que 1 000 m (pas « 1000 m »).
    expect(formatDistanceM(999.5)).toBe("1,0 km");
    expect(formatDistanceM(1000)).toBe("1,0 km");
    // 9 999 m arrondit à 10,0 km : même rendu que 10 000 m (pas « 10,0 km »).
    expect(formatDistanceM(9999)).toBe("10 km");
    expect(formatDistanceM(10_000)).toBe("10 km");
    // 9 949 m reste sous la barre : une décimale.
    expect(formatDistanceM(9949)).toBe("9,9 km");
  });

  it("borne les valeurs négatives ou invalides à 0 m", () => {
    expect(formatDistanceM(-12)).toBe("0 m");
    expect(formatDistanceM(Number.NaN)).toBe("0 m");
  });
});

describe("formatDistanceIn", () => {
  it("force les mètres entiers quelle que soit la distance", () => {
    expect(formatDistanceIn("m", 0)).toBe("0 m");
    expect(formatDistanceIn("m", 45.4)).toBe("45 m");
    expect(formatDistanceIn("m", 9083.4)).toBe("9083 m");
    expect(formatDistanceIn("m", 12_000)).toBe("12000 m");
  });

  it("force les kilomètres avec une décimale à virgule française", () => {
    expect(formatDistanceIn("km", 0)).toBe("0,0 km");
    expect(formatDistanceIn("km", 450)).toBe("0,5 km");
    expect(formatDistanceIn("km", 1240)).toBe("1,2 km");
    expect(formatDistanceIn("km", 9100)).toBe("9,1 km");
  });

  it("arrondit au kilomètre entier à partir de 10 km, comme formatDistanceM", () => {
    // Seuil décidé sur la valeur arrondie : 9 999 m devient « 10,0 » → « 10 km ».
    expect(formatDistanceIn("km", 9949)).toBe("9,9 km");
    expect(formatDistanceIn("km", 9999)).toBe("10 km");
    expect(formatDistanceIn("km", 10_000)).toBe("10 km");
    expect(formatDistanceIn("km", 16_700)).toBe("17 km");
  });

  it("borne les valeurs négatives ou invalides à zéro", () => {
    expect(formatDistanceIn("m", -12)).toBe("0 m");
    expect(formatDistanceIn("m", Number.NaN)).toBe("0 m");
    expect(formatDistanceIn("km", -12)).toBe("0,0 km");
    expect(formatDistanceIn("km", Number.NaN)).toBe("0,0 km");
  });
});

describe("formatTimeOfDay", () => {
  it("zéro-padde heures et minutes", () => {
    const epochMs = new Date(2026, 0, 15, 9, 5).getTime();
    expect(formatTimeOfDay(epochMs)).toBe("09:05");
  });

  it("affiche 21:15 sans padding nécessaire", () => {
    const epochMs = new Date(2026, 0, 15, 21, 15).getTime();
    expect(formatTimeOfDay(epochMs)).toBe("21:15");
  });

  it("affiche « --:-- » pour un epoch non fini (ETA indisponible)", () => {
    expect(formatTimeOfDay(Number.NaN)).toBe("--:--");
    expect(formatTimeOfDay(Number.POSITIVE_INFINITY)).toBe("--:--");
    expect(formatTimeOfDay(Number.NEGATIVE_INFINITY)).toBe("--:--");
  });
});

describe("isDistanceUnit", () => {
  it("reconnaît les deux unités valides", () => {
    expect(isDistanceUnit("km")).toBe(true);
    expect(isDistanceUnit("m")).toBe(true);
  });

  it("rejette tout le reste", () => {
    expect(isDistanceUnit("miles")).toBe(false);
    expect(isDistanceUnit("")).toBe(false);
    expect(isDistanceUnit(null)).toBe(false);
    expect(isDistanceUnit(undefined)).toBe(false);
    expect(isDistanceUnit(42)).toBe(false);
  });
});

describe("formatTrailName", () => {
  it("remet en minuscules les mots de liaison capitalisés par OSM", () => {
    expect(formatTrailName("Tour Du Mont Blanc - Variante Des Fiz")).toBe(
      "Tour du Mont Blanc - Variante des Fiz",
    );
    expect(formatTrailName("Lac D'Anterne Par Le Col")).toBe("Lac d'Anterne par le Col");
  });

  it("garde le premier mot et les sigles intacts", () => {
    expect(formatTrailName("Le Tour Du Lac")).toBe("Le Tour du Lac");
    expect(formatTrailName("GR 5 DU NORD")).toBe("GR 5 DU NORD");
  });

  it("remplace les tirets bas des identifiants techniques", () => {
    expect(formatTrailName("GaB_TMB_S01")).toBe("GaB TMB S01");
  });

  it("laisse un nom déjà propre inchangé", () => {
    expect(formatTrailName("Boucle du Lac Vert")).toBe("Boucle du Lac Vert");
  });
});

describe("formatPlaceFrom", () => {
  it("accorde la préposition « de » avec le nom de commune", () => {
    expect(formatPlaceFrom("Chamonix-Mont-Blanc")).toBe("de Chamonix-Mont-Blanc");
    expect(formatPlaceFrom("Orbey")).toBe("d'Orbey");
    expect(formatPlaceFrom("Évian-les-Bains")).toBe("d'Évian-les-Bains");
    expect(formatPlaceFrom("Le Syndicat")).toBe("du Syndicat");
    expect(formatPlaceFrom("Les Houches")).toBe("des Houches");
    expect(formatPlaceFrom("La Bresse")).toBe("de La Bresse");
    expect(formatPlaceFrom("L'Alpe-d'Huez")).toBe("de L'Alpe-d'Huez");
  });

  it("n'élide pas devant un h (souvent aspiré)", () => {
    expect(formatPlaceFrom("Haguenau")).toBe("de Haguenau");
  });
});
