import { describe, expect, it } from "vitest";
import type { DailyOutlook } from "../weather";
import { buildChecklist, weatherForChecklist, type ChecklistSection } from "./index";
import { CHECKLIST_ICONS } from "./icons";
import { ZONE_ORDER } from "./pack-diagram";

const allItems = (sections: ChecklistSection[]) => sections.flatMap((s) => s.items);
const find = (sections: ChecklistSection[], id: string) =>
  allItems(sections).find((i) => i.id === id);

describe("buildChecklist", () => {
  it("sortie à la journée : base seule, sans couchage ni cuisine de bivouac", () => {
    const sections = buildChecklist({ days: 1, people: 1 });
    for (const id of ["gourde", "veste-pluie", "frontale", "trousse-secours", "carte-boussole"]) {
      expect(find(sections, id), id).toBeDefined();
    }
    for (const id of ["tente", "duvet", "matelas", "rechaud", "lyophilises"]) {
      expect(find(sections, id), id).toBeUndefined();
    }
  });

  it("multi-jours : le couchage et la cuisine apparaissent", () => {
    const sections = buildChecklist({ days: 2, people: 1 });
    for (const id of ["tente", "duvet", "matelas", "rechaud", "popote", "filtre-eau"]) {
      expect(find(sections, id), id).toBeDefined();
    }
  });

  it("quantités : cartouches et chaussettes suivent jours × personnes", () => {
    const two = buildChecklist({ days: 2, people: 1 });
    expect(find(two, "cartouche")).toMatchObject({ qty: 1, qtyUnit: "u" });
    expect(find(two, "chaussettes")).toMatchObject({ qty: 2 });

    const big = buildChecklist({ days: 5, people: 4 });
    expect(find(big, "cartouche")).toMatchObject({ qty: 3 }); // ceil(20/8)
    expect(find(big, "chaussettes")).toMatchObject({ qty: 3 }); // plafonné
  });

  it("froid : doudoune sous 5 °C, bonnet-gants sous 0 °C", () => {
    const mild = buildChecklist({ days: 2, people: 1, weather: { tMinC: 12 } });
    expect(find(mild, "doudoune")).toBeUndefined();

    const cold = buildChecklist({ days: 2, people: 1, weather: { tMinC: 4 } });
    expect(find(cold, "doudoune")?.reasonKey).toBe("checklist.reasons.cold");
    expect(find(cold, "bonnet-gants")).toBeUndefined();

    const freezing = buildChecklist({ days: 2, people: 1, weather: { tMinC: -2 } });
    expect(find(freezing, "bonnet-gants")).toBeDefined();
  });

  it("sans météo fournie, aucun item conditionné météo", () => {
    const sections = buildChecklist({ days: 3, people: 2 });
    expect(find(sections, "doudoune")).toBeUndefined();
    expect(find(sections, "housse-pluie")).toBeUndefined();
  });

  it("pluie probable : housse de pluie", () => {
    const wet = buildChecklist({ days: 1, people: 1, weather: { precipProbMax: 60 } });
    expect(find(wet, "housse-pluie")?.reasonKey).toBe("checklist.reasons.rain");
    const dry = buildChecklist({ days: 1, people: 1, weather: { precipProbMax: 10 } });
    expect(find(dry, "housse-pluie")).toBeUndefined();
  });

  it("cohérence : ids uniques, icônes existantes, zones connues, sections non vides", () => {
    const sections = buildChecklist({
      days: 7,
      people: 2,
      weather: { tMinC: -5, precipProbMax: 90, stormy: true },
    });
    const items = allItems(sections);
    const ids = items.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of items) {
      expect(CHECKLIST_ICONS[item.icon], item.id).toBeDefined();
      expect(ZONE_ORDER).toContain(item.zone);
    }
    for (const section of sections) {
      expect(section.items.length).toBeGreaterThan(0);
    }
  });
});

describe("weatherForChecklist", () => {
  const day = (date: string, over: Partial<DailyOutlook> = {}): DailyOutlook => ({
    date,
    weatherCode: 2,
    temperatureMinC: 8,
    temperatureMaxC: 18,
    precipitationMm: 0,
    precipitationProbability: 20,
    windSpeedMaxKmh: 15,
    sunrise: `${date}T06:10`,
    sunset: `${date}T21:30`,
    ...over,
  });

  const daily = [
    day("2026-07-11", { temperatureMinC: 10, precipitationProbability: 10 }),
    day("2026-07-12", { temperatureMinC: 3, precipitationProbability: 70 }),
    day("2026-07-13", { temperatureMinC: 6, precipitationProbability: 30, weatherCode: 95 }),
  ];

  it("agrège min des minimales et max des probabilités sur la fenêtre", () => {
    expect(weatherForChecklist(daily, "2026-07-11", 2)).toEqual({
      tMinC: 3,
      precipProbMax: 70,
      stormy: false,
    });
  });

  it("la fenêtre décalée saute les premiers jours et détecte l'orage", () => {
    expect(weatherForChecklist(daily, "2026-07-12", 2)).toEqual({
      tMinC: 3,
      precipProbMax: 70,
      stormy: true,
    });
  });

  it("sans date de départ : les `days` premiers jours", () => {
    expect(weatherForChecklist(daily, undefined, 1)).toEqual({
      tMinC: 10,
      precipProbMax: 10,
      stormy: false,
    });
  });

  it("fenêtre hors prévisions → vide", () => {
    expect(weatherForChecklist(daily, "2026-08-01", 2)).toEqual({});
  });
});
