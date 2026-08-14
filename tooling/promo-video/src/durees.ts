/**
 * SOURCE UNIQUE du montage V13 « On les suit » : plans, durées et repères
 * de synchro. Scènes, légendes et mixage audio (scripts/mixage.mjs, Node 24
 * type-stripping) dérivent tous d'ici : ce fichier ne doit JAMAIS importer
 * `remotion` ni React.
 *
 * 10 plans en coupes franches : prises de vues IA (Higgsfield) en alternance
 * avec l'UI réelle plein cadre + un plan signature composité. SANS VOIX.
 */

export const FPS = 30;

export type TypePlan = "ia" | "ui" | "sig";

export interface PlanDef {
  id: string;
  /** Durée en frames (30 fps). */
  duree: number;
  type: TypePlan;
}

/** Montage principal — 900 frames = 30 s pile. */
const DEFS: readonly PlanDef[] = [
  { id: "foret", duree: 105, type: "ia" },     // FPV forêt → révélation montagne
  { id: "duo", duree: 75, type: "ia" },        // le duo découvert, téléphone en main
  { id: "sac", duree: 45, type: "ia" },        // flashback éclair : le sac de la veille
  { id: "preparer", duree: 90, type: "ui" },   // montage éclair UI : 4 micro-coupes
  { id: "montee", duree: 105, type: "ia" },    // la montée, caméra portée
  { id: "signature", duree: 90, type: "sig" }, // le dénivelé en temps réel, composité
  { id: "ciel", duree: 105, type: "ia" },      // le ciel se charge, le duo s'arrête
  { id: "meteo", duree: 75, type: "ui" },      // vigilance plein cadre, tonnerre
  { id: "sommet", duree: 105, type: "ia" },    // éclaircie, geste de victoire
  { id: "cta", duree: 105, type: "ui" },       // badge, action, mentions
];

/** Cut 15 s — 450 frames : accroche → produit en main → preuve → action. */
const DEFS_15: readonly PlanDef[] = [
  { id: "foret", duree: 75, type: "ia" },
  { id: "duo", duree: 60, type: "ia" },
  { id: "signature", duree: 105, type: "sig" },
  { id: "meteo", duree: 90, type: "ui" },
  { id: "cta", duree: 120, type: "ui" },
];

export interface Plan extends PlanDef {
  /** Frame de début dans le montage. */
  debut: number;
}

function calcule(defs: readonly PlanDef[]): Plan[] {
  const plans: Plan[] = [];
  let curseur = 0;
  for (const def of defs) {
    plans.push({ ...def, debut: curseur });
    curseur += def.duree;
  }
  return plans;
}

export const PLANS: readonly Plan[] = calcule(DEFS);
export const PLANS_15: readonly Plan[] = calcule(DEFS_15);
export const TOTAL_FRAMES = PLANS.reduce((s, c) => s + c.duree, 0);
export const TOTAL_FRAMES_15 = PLANS_15.reduce((s, c) => s + c.duree, 0);

/** Plan par id — null si absent du montage (cut 15 s). */
export function plan(plans: readonly Plan[], id: string): Plan | null {
  return plans.find((p) => p.id === id) ?? null;
}

/** Micro-coupes du montage éclair, locales à `preparer` (4 plans de ~22 f). */
export const MICRO_COUPES = [0, 23, 45, 68] as const;

/**
 * Repères ABSOLUS du montage — partagés entre scènes, légendes et
 * scripts/mixage.mjs. Calculés depuis la liste de plans passée : le
 * montage principal et le cut 15 s obtiennent chacun les leurs.
 */
export function reperes(plans: readonly Plan[]) {
  const prep = plan(plans, "preparer");
  const montee = plan(plans, "montee");
  const meteo = plan(plans, "meteo");
  const cta = plan(plans, "cta");
  if (!meteo || !cta) throw new Error("Montage sans météo ou sans CTA");
  return {
    /** Débuts de plan (hors frame 0) : un thump par coupe franche. */
    coupes: plans.slice(1).map((p) => p.debut),
    /** Micro-coupes du montage éclair (vide sur le cut 15 s). */
    microCoupes: prep ? MICRO_COUPES.map((d) => prep.debut + d) : [],
    /** Apparition de la légende « 4 000 sentiers » (accent doux). */
    quatreMille: prep ? prep.debut + 8 : null,
    /** Départ des pas/souffle de la montée (null sur le cut 15 s). */
    souffle: montee ? montee.debut + 6 : null,
    tonnerre: meteo.debut + 30,
    pluie: meteo.debut + 42,
    ctaBadge: cta.debut + 30,
    ctaAction: cta.debut + 58,
  };
}
