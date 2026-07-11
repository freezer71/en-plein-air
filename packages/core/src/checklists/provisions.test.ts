import { describe, expect, it } from "vitest";
import { computeProvisions } from "./provisions";

describe("computeProvisions", () => {
  it("3 jours à 2 : tous les repas, quantités × personnes", () => {
    const plan = computeProvisions(3, 2);
    const byId = Object.fromEntries(plan.lines.map((l) => [l.id, l]));
    // Pas de petit-déj le jour 1 ni de dîner le dernier jour.
    expect(byId["petitDejeuner"]).toMatchObject({ count: 4, totalGrams: 600 });
    expect(byId["dejeuner"]).toMatchObject({ count: 6, totalGrams: 1500 });
    expect(byId["diner"]).toMatchObject({ count: 4, totalGrams: 800 });
    expect(byId["encas"]).toMatchObject({ count: 6, totalGrams: 900 });
    expect(plan.totalGrams).toBe(3800);
  });

  it("journée simple : déjeuner et encas seulement", () => {
    const plan = computeProvisions(1, 1);
    expect(plan.lines.map((l) => l.id).sort()).toEqual(["dejeuner", "encas"]);
  });

  it("le rythme de croisière reste dans la fourchette 700-900 g/pers/jour", () => {
    const plan = computeProvisions(10, 1);
    expect(plan.gramsPerPersonDay).toBeGreaterThanOrEqual(700);
    expect(plan.gramsPerPersonDay).toBeLessThanOrEqual(900);
  });

  it("le total est linéaire en nombre de personnes", () => {
    expect(computeProvisions(3, 2).totalGrams).toBe(computeProvisions(3, 1).totalGrams * 2);
  });
});
