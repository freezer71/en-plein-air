/**
 * SOURCE UNIQUE du montage : chapitres, durées, offsets et fenêtres de voix
 * off. Tout le reste (scènes, sous-titres, mixage audio) dérive de ce fichier.
 *
 * Montage en COUPES FRANCHES (aucun chevauchement) : l'alternance
 * sombre/clair et les inter-titres encre portent le rythme. Les chapitres
 * `elastique` s'allongent d'eux-mêmes si leur clip VO mesuré déborde
 * (Voxtral varie fortement d'une prise à l'autre).
 *
 * Ce fichier est aussi importé par scripts/mixage.mjs (Node 24,
 * type-stripping natif) : il ne doit JAMAIS importer `remotion` ni React.
 */

// Extension explicite : ce fichier est aussi chargé par Node en
// type-stripping (scripts/mixage.mjs), qui ne résout pas les imports nus.
import { VO } from "./vo.ts";

export const FPS = 30;

/**
 * SANS VOIX OFF (décision du 10 août 2026) : l'information passe par
 * l'écran (inter-titres + lignes éditoriales), la musique porte seule
 * l'énergie. Le pipeline VO complet reste en place : rebasculer ce drapeau
 * suffit à le réactiver (fenêtres, ducking et sous-titres suivent).
 */
export const VO_ACTIVE = false;

/** Marge de respiration (frames) après un clip VO dans un chapitre élastique. */
const QUEUE = 12;

/** Durée totale au-delà de laquelle on prévient (55 s : plafond réseaux). */
const PLAFOND_FRAMES = 55 * FPS;

/** Ambiance de fond du chapitre — pilote l'alternance sombre/clair. */
export type Mode = "clair" | "encre" | "aube" | "crepuscule";

export interface ChapitreDef {
  id: string;
  /** Durée de base en frames — extensible si `elastique`. */
  base: number;
  mode: Mode;
  /** Texte de l'inter-titre encre (chapitres cartons uniquement). */
  titre?: string;
  /** Slug du clip VO joué pendant ce chapitre (cf. vo-script.ts). */
  vo?: string;
  /** Décalage du départ du clip VO après le début du chapitre (frames). */
  voDecalage?: number;
  /** Le chapitre s'allonge si son clip VO mesuré déborde. */
  elastique?: boolean;
  /** Le clip VO a le droit de déborder sur le chapitre suivant (v8). */
  voDeborde?: boolean;
}

/**
 * Le storyboard : une journée sur le Grand Balcon Sud, de l'aube au matin
 * suivant. ~49,5 s. Aucune plage claire ne dépasse ~8 s.
 */
// PRÉSENTATION « UI PLEIN CADRE » (10 août 2026) : hors le hook nature
// éclair, l'interlude crépuscule et le CTA, chaque chapitre est une
// interface de l'app qui REMPLIT l'écran — pas d'histoire de personnages,
// l'app est la star. ~39 s.
const DEFS: readonly ChapitreDef[] = [
  // 96 frames : le hook respire — titre posé et LISIBLE, puis le lever.
  { id: "aube", base: 96, mode: "aube", vo: "v1-aube", voDecalage: 38, voDeborde: true },
  { id: "int1", base: 48, mode: "encre", titre: "La flèche suit le sentier." },
  { id: "guidage", base: 175, mode: "clair", elastique: true, vo: "v3-guidage", voDecalage: 12 },
  { id: "int2", base: 48, mode: "encre", titre: "Le réseau s'arrête." },
  { id: "horsligne", base: 130, mode: "clair", elastique: true, vo: "v4-horsligne", voDecalage: 8 },
  { id: "int3", base: 48, mode: "encre", titre: "La météo du sentier." },
  { id: "meteo", base: 120, mode: "clair", elastique: true, vo: "v5-meteo", voDecalage: 6 },
  { id: "crepuscule", base: 40, mode: "crepuscule" },
  { id: "bivouac", base: 140, mode: "encre", elastique: true, vo: "v6-bivouac", voDecalage: 10 },
  { id: "bonus", base: 155, mode: "clair", elastique: true, vo: "v7-bonus", voDecalage: 8 },
  {
    id: "int4",
    base: 48,
    mode: "encre",
    // Chiffre de preuve — 4 045 sentiers actifs en prod (arrondi conservateur).
    titre: "4 000 sentiers, déjà sur le terrain.",
    vo: "v8-cta",
    voDecalage: 12,
    voDeborde: true,
  },
  // Le payoff : la boucle du hook se referme — le duo est arrivé,
  // « La montagne appelle. » → « Répondez. » — juste avant le CTA.
  { id: "payoff", base: 90, mode: "crepuscule" },
  { id: "cta", base: 150, mode: "encre" },
];

/**
 * MONTAGE COURT (15 s pile) pour Reels/TikTok : hook → guidage →
 * hors-ligne → CTA, sans cartons — les plongées blaze enchaînent
 * directement les scènes. Les scènes s'adaptent (timings relatifs à
 * `chapitre.duree`).
 */
const DEFS_15: readonly ChapitreDef[] = [
  { id: "aube", base: 50, mode: "aube" },
  { id: "guidage", base: 140, mode: "clair" },
  { id: "horsligne", base: 120, mode: "clair" },
  { id: "cta", base: 140, mode: "encre" },
];

export interface Chapitre extends ChapitreDef {
  /** Durée effective (base, éventuellement étirée par la VO). */
  duree: number;
  /** Frame de début dans le montage. */
  debut: number;
}

function calculeChapitres(defs: readonly ChapitreDef[]): Chapitre[] {
  const chapitres: Chapitre[] = [];
  let curseur = 0;
  for (const def of defs) {
    let duree = def.base;
    if (VO_ACTIVE && def.elastique && def.vo) {
      const clip = VO[def.vo];
      if (clip) {
        duree = Math.max(duree, (def.voDecalage ?? 0) + clip.durF + QUEUE);
      }
    }
    chapitres.push({ ...def, duree, debut: curseur });
    curseur += duree;
  }
  return chapitres;
}

/**
 * Beats du hook d'ouverture (frames locales au chapitre aube), partagés
 * entre S1Aube et scripts/mixage.mjs : un thump par mot du titre, puis le
 * LEVER de soleil (boom, flash, musique). Dérivés de la durée du chapitre :
 * le montage principal (96) respire, le cut 15 s (50) reste serré.
 */
export function beatsAube(duree: number) {
  return { mots: [6, 13, 20] as const, lever: Math.max(28, duree - 40) };
}

export const CHAPITRES: readonly Chapitre[] = calculeChapitres(DEFS);
export const CHAPITRES_15: readonly Chapitre[] = calculeChapitres(DEFS_15);

export const TOTAL_FRAMES = CHAPITRES.reduce((somme, c) => somme + c.duree, 0);
export const TOTAL_FRAMES_15 = CHAPITRES_15.reduce((somme, c) => somme + c.duree, 0);

export function chapitre(id: string): Chapitre {
  const trouve = CHAPITRES.find((c) => c.id === id);
  if (!trouve) throw new Error(`Chapitre inconnu : ${id}`);
  return trouve;
}

/** Fenêtre absolue d'un clip VO dans le montage (pour mixage et sous-titres). */
export interface FenetreVo {
  slug: string;
  chapitreId: string;
  debutF: number;
  finF: number;
  debutS: number;
  finS: number;
}

export const FENETRES_VO: readonly FenetreVo[] = (VO_ACTIVE
  ? CHAPITRES.filter((c) => c.vo)
  : []
).map(
  (c) => {
    const clip = VO[c.vo!];
    if (!clip) throw new Error(`Clip VO inconnu : ${c.vo}`);
    const debutF = c.debut + (c.voDecalage ?? 0);
    const finF = debutF + clip.durF;
    return {
      slug: c.vo!,
      chapitreId: c.id,
      debutF,
      finF,
      debutS: debutF / FPS,
      finS: finF / FPS,
    };
  },
);

// ── Garde-fous : signale les débordements plutôt que de les masquer. ─────────
for (const fenetre of FENETRES_VO) {
  const c = chapitre(fenetre.chapitreId);
  const index = CHAPITRES.indexOf(c);
  const suivant = CHAPITRES[index + 1];
  // Un clip `voDeborde` peut mordre sur le chapitre suivant, jamais au-delà.
  const limite = c.voDeborde
    ? suivant
      ? suivant.debut + suivant.duree
      : TOTAL_FRAMES - 15
    : c.debut + c.duree;
  if (fenetre.finF > limite) {
    console.warn(
      `[durees] Le clip ${fenetre.slug} déborde (${fenetre.finF} > ${limite}) — ` +
        `allonger le chapitre ${fenetre.chapitreId} ou resserrer le texte.`,
    );
  }
}
if (TOTAL_FRAMES > PLAFOND_FRAMES) {
  console.warn(
    `[durees] Montage trop long : ${TOTAL_FRAMES} frames (${(TOTAL_FRAMES / FPS).toFixed(1)} s) ` +
      `> ${PLAFOND_FRAMES} — rogner les bases élastiques, jamais les cartons.`,
  );
}
