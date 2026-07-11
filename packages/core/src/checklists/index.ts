import type { DailyOutlook } from "../weather";
import type { ChecklistIconName } from "./icons";
import type { PackZone } from "./pack-diagram";

export * from "./icons";
export * from "./pack-diagram";
export * from "./provisions";

/**
 * Checklist de sac à dos adaptative : une base commune et des règles
 * conditionnelles déclaratives (durée, froid, pluie). Les libellés vivent
 * dans i18n sous `checklist.items.<id>` — les ids sont stables, ils sont
 * persistés dans `trips.checked_items`.
 */

export type ChecklistSectionId =
  | "abri"
  | "cuisine"
  | "eau"
  | "vetements"
  | "securite"
  | "hygiene";

export interface ChecklistWeather {
  /** Minimale la plus basse sur la fenêtre du trip (°C). */
  tMinC?: number;
  /** Probabilité de précipitations maximale sur la fenêtre (%). */
  precipProbMax?: number;
  stormy?: boolean;
}

export interface ChecklistParams {
  days: number;
  people: number;
  weather?: ChecklistWeather;
}

export interface ChecklistItem {
  id: string;
  icon: ChecklistIconName;
  zone: PackZone;
  qty?: number;
  qtyUnit?: "u" | "g" | "L";
  /** Vital (sécurité/autonomie) plutôt que confort. */
  essential: boolean;
  /** Clé i18n expliquant pourquoi l'item apparaît (ex. froid annoncé). */
  reasonKey?: string;
}

export interface ChecklistSection {
  id: ChecklistSectionId;
  items: ChecklistItem[];
}

interface ItemDef {
  id: string;
  section: ChecklistSectionId;
  icon: ChecklistIconName;
  zone: PackZone;
  essential: boolean;
  /** Inclus à partir de N jours. */
  minDays?: number;
  /** Inclus quand la minimale prévue passe sous ce seuil (°C). */
  maxTMinC?: number;
  /** Inclus quand la probabilité de pluie atteint ce seuil (%). */
  minPrecipProb?: number;
  reasonKey?: string;
  qty?: (params: ChecklistParams) => number;
  qtyUnit?: "u" | "g" | "L";
}

const SECTION_ORDER: readonly ChecklistSectionId[] = [
  "abri",
  "cuisine",
  "eau",
  "vetements",
  "securite",
  "hygiene",
];

const ITEMS: readonly ItemDef[] = [
  // Abri & couchage
  { id: "tente", section: "abri", icon: "tente", zone: "dos", essential: true, minDays: 2 },
  { id: "duvet", section: "abri", icon: "duvet", zone: "fond", essential: true, minDays: 2 },
  { id: "matelas", section: "abri", icon: "matelas", zone: "exterieur", essential: true, minDays: 2 },
  {
    id: "housse-pluie", section: "abri", icon: "housse-pluie", zone: "exterieur",
    essential: false, minPrecipProb: 30, reasonKey: "checklist.reasons.rain",
  },
  // Cuisine
  { id: "rechaud", section: "cuisine", icon: "rechaud", zone: "dos", essential: true, minDays: 2 },
  {
    id: "cartouche", section: "cuisine", icon: "cartouche", zone: "milieu", essential: true,
    minDays: 2, qty: ({ days, people }) => Math.ceil((days * people) / 8), qtyUnit: "u",
  },
  { id: "popote", section: "cuisine", icon: "popote", zone: "dos", essential: true, minDays: 2 },
  { id: "lyophilises", section: "cuisine", icon: "lyophilises", zone: "dos", essential: true, minDays: 2 },
  { id: "encas", section: "cuisine", icon: "encas", zone: "poches", essential: true },
  { id: "couteau", section: "cuisine", icon: "couteau", zone: "rabat", essential: true },
  // Eau
  { id: "gourde", section: "eau", icon: "gourde", zone: "poches", essential: true },
  { id: "filtre-eau", section: "eau", icon: "filtre-eau", zone: "haut", essential: true, minDays: 2 },
  // Vêtements
  { id: "veste-pluie", section: "vetements", icon: "veste-pluie", zone: "haut", essential: true },
  { id: "polaire", section: "vetements", icon: "polaire", zone: "milieu", essential: true, minDays: 2 },
  {
    id: "doudoune", section: "vetements", icon: "doudoune", zone: "haut", essential: true,
    maxTMinC: 5, reasonKey: "checklist.reasons.cold",
  },
  {
    id: "bonnet-gants", section: "vetements", icon: "bonnet-gants", zone: "poches",
    essential: true, maxTMinC: 0, reasonKey: "checklist.reasons.cold",
  },
  { id: "casquette", section: "vetements", icon: "casquette", zone: "poches", essential: true },
  { id: "rechange", section: "vetements", icon: "rechange", zone: "fond", essential: false, minDays: 2 },
  {
    id: "chaussettes", section: "vetements", icon: "chaussettes", zone: "poches", essential: true,
    minDays: 2, qty: ({ days }) => Math.min(days, 3), qtyUnit: "u",
  },
  // Sécurité
  { id: "trousse-secours", section: "securite", icon: "trousse-secours", zone: "haut", essential: true },
  { id: "frontale", section: "securite", icon: "frontale", zone: "rabat", essential: true },
  { id: "couverture-survie", section: "securite", icon: "couverture-survie", zone: "rabat", essential: true },
  { id: "carte-boussole", section: "securite", icon: "carte-boussole", zone: "rabat", essential: true },
  { id: "batterie", section: "securite", icon: "batterie", zone: "rabat", essential: false, minDays: 2 },
  // Hygiène
  { id: "creme-solaire", section: "hygiene", icon: "creme-solaire", zone: "rabat", essential: true },
  { id: "trousse-hygiene", section: "hygiene", icon: "trousse-hygiene", zone: "milieu", essential: true, minDays: 2 },
];

function isIncluded(def: ItemDef, params: ChecklistParams): boolean {
  if (def.minDays != null && params.days < def.minDays) return false;
  if (def.maxTMinC != null) {
    const tMin = params.weather?.tMinC;
    if (tMin == null || tMin > def.maxTMinC) return false;
  }
  if (def.minPrecipProb != null) {
    const prob = params.weather?.precipProbMax;
    if (prob == null || prob < def.minPrecipProb) return false;
  }
  return true;
}

export function buildChecklist(params: ChecklistParams): ChecklistSection[] {
  const sections: ChecklistSection[] = [];
  for (const sectionId of SECTION_ORDER) {
    const items: ChecklistItem[] = [];
    for (const def of ITEMS) {
      if (def.section !== sectionId || !isIncluded(def, params)) continue;
      items.push({
        id: def.id,
        icon: def.icon,
        zone: def.zone,
        essential: def.essential,
        ...(def.reasonKey ? { reasonKey: def.reasonKey } : {}),
        ...(def.qty ? { qty: def.qty(params), qtyUnit: def.qtyUnit ?? "u" } : {}),
      });
    }
    if (items.length > 0) sections.push({ id: sectionId, items });
  }
  return sections;
}

/**
 * Agrège les prévisions quotidiennes sur la fenêtre du trip (date de départ
 * incluse, `days` jours) en conditions pour la checklist. Fenêtre hors
 * prévisions → objet vide (checklist non conditionnée météo).
 */
export function weatherForChecklist(
  daily: readonly DailyOutlook[],
  startDate?: string,
  days?: number,
): ChecklistWeather {
  let window = startDate ? daily.filter((d) => d.date >= startDate) : [...daily];
  if (days != null) window = window.slice(0, days);
  if (window.length === 0) return {};
  return {
    tMinC: Math.min(...window.map((d) => d.temperatureMinC)),
    precipProbMax: Math.max(...window.map((d) => d.precipitationProbability)),
    stormy: window.some((d) => d.weatherCode >= 95),
  };
}
