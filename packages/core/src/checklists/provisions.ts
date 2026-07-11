/**
 * Guide de provisions multi-jours : heuristique simple par personne-jour
 * (~750 g/jour en rythme de croisière, fourchette usuelle 700-900 g de
 * nourriture sèche/lyophilisée). Le jour 1 part après le petit-déjeuner,
 * le dernier jour se termine avant le dîner.
 */

export type MealId = "petitDejeuner" | "dejeuner" | "diner" | "encas";

export interface ProvisionLine {
  id: MealId;
  /** Nombre de rations pour tout le groupe. */
  count: number;
  gramsPerUnit: number;
  totalGrams: number;
}

export interface ProvisionPlan {
  lines: ProvisionLine[];
  totalGrams: number;
  gramsPerPersonDay: number;
}

const MEALS: { id: MealId; gramsPerUnit: number; perDays: (days: number) => number }[] = [
  { id: "petitDejeuner", gramsPerUnit: 150, perDays: (days) => days - 1 },
  { id: "dejeuner", gramsPerUnit: 250, perDays: (days) => days },
  { id: "diner", gramsPerUnit: 200, perDays: (days) => days - 1 },
  { id: "encas", gramsPerUnit: 150, perDays: (days) => days },
];

export function computeProvisions(days: number, people: number): ProvisionPlan {
  const lines: ProvisionLine[] = [];
  for (const meal of MEALS) {
    const count = Math.max(0, meal.perDays(days)) * people;
    if (count === 0) continue;
    lines.push({
      id: meal.id,
      count,
      gramsPerUnit: meal.gramsPerUnit,
      totalGrams: count * meal.gramsPerUnit,
    });
  }
  const totalGrams = lines.reduce((sum, l) => sum + l.totalGrams, 0);
  return {
    lines,
    totalGrams,
    gramsPerPersonDay: Math.round(totalGrams / Math.max(1, days * people)),
  };
}
