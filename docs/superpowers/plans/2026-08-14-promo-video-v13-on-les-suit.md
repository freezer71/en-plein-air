# Vidéo promo V13 « On les suit » — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Produire la vidéo promo V13 : 10 plans où des prises de vues générées par IA (Higgsfield) alternent avec l'UI réelle de l'app, assemblées dans Remotion (30 s 9:16 + habillage 16:9 + cut 15 s).

**Architecture:** `src/durees.ts` refondu en `PLANS`/`PLANS_15` reste la source unique de synchro ; les plans IA sont fabriqués en deux phases gated (images-clés validées → animation image-to-video → upscale 30 fps → `public/ia/`) puis lus plein cadre par `<OffthreadVideo>` ; le 16:9 est un habillage du master vertical (9:16 centré à l'échelle 0,5625 sur le fond papier, CTA natif hors master).

**Tech Stack:** Remotion 4.0.507 (npm autonome, jamais pnpm), MCP Higgsfield (nano_banana_pro, cinematic_studio_video_v2, seedance_2_5 en joker, upscale_video ByteDance), ffmpeg/ffprobe, node:test.

## Global Constraints

- Spec : `docs/superpowers/specs/2026-08-14-promo-video-v13-design.md`. Branche `promo-video-v13` (créée depuis `promo-video-v12`, spec commité a0778fd).
- **Jamais de `git push`** sans accord explicite de l'utilisateur.
- **Deux gates utilisateur** : gate 1 = planche contact des images-clés AVANT toute animation vidéo ; gate 2 = aperçus `--scale 0.5 --crf 23` AVANT tout rendu final `--crf 16`.
- **Tâches 2, 3 et 8 : exécution par le contrôleur de session** (gates utilisateur, outils MCP Higgsfield, jugement visuel itératif) — ne pas les dispatcher à un sous-agent. Les autres tâches sont délégables.
- Économie IA : **itérer sur l'image (2 crédits), jamais sur la vidéo (7,5+ crédits)** ; préflight `get_cost:true` avant chaque génération ; enveloppe ~250 crédits, solde vérifié avant la phase 2.
- Prompts de génération IA **en anglais** ; le duo **jamais en gros plan visage** (plan large, de dos, trois quarts).
- Vidéo **sans voix** ; UI et légendes en français ; **zéro emoji** ; pas de `filter` CSS ; pas de `Math.random()`/`Date.now()` (pseudo-aléa seedé uniquement) ; tout dérive de `useCurrentFrame`.
- Verbatims exacts — légendes : « La montagne, sans réseau ni hasard. » / « 4 000 sentiers, déjà sur le terrain. » / « Le dénivelé, en temps réel. » / « Météo montagne. Consultable hors ligne. » ; badge : « Gratuite sur iOS — bientôt sur Android » ; action : « Téléchargez-la avant votre prochaine rando. » ; mentions : « Météo-France AROME & ARPEGE · OpenStreetMap · Plan IGN Géoplateforme · Norme DIN 33466 / Vallée de Chamonix — zone pilote · Séquences paysages générées par IA. » (le caveat bivouac a disparu avec le bivouac).
- Safe zones 9:16 : rien au-dessus de height×0,075 ni sous height×0,845.
- Clips `public/ia/*.mp4` : muets, h264 yuv420p, 1080×1920 (ou plus), **30 fps exactement**, commités.
- Leçon V12 (revue finale C1) : un `<OffthreadVideo>` lit la timeline de la `<Sequence>` englobante — chaque micro-plan a SA propre `<Sequence>` ; toute vérification de mouvement se fait par **PAIRES de frames du même plan**, jamais un still isolé.
- Après tout changement de durées : `npm run mix` avant le rendu.
- Commandes depuis `tooling/promo-video` (`npm install` déjà fait ; `npx tsc --noEmit`, `node --test --experimental-strip-types src/`, `npx remotion render/still`).

---

## Vue d'ensemble des fichiers

- Refonte : `src/durees.ts`, `src/durees.test.ts`, `src/PromoVideo.tsx`, `src/cartons/Legende.tsx`, `scripts/mixage.mjs`.
- Créés : `src/plans/index.tsx`, `src/plans/PlanIa.tsx`, `src/plans/PlanPreparer.tsx`, `src/plans/PlanMeteo.tsx`, `src/plans/PlanSignature.tsx`, `src/plans/PlanCta.tsx`, `public/ia/*.mp4` (7 clips), `tooling/promo-video/ia/journal.md` + `ia/images-cles/*.png` (fiche + images validées), `public/audio/sfx/oiseaux.mp3`, `public/audio/sfx/pas.mp3`.
- Supprimés : `src/stations/` (tout le dossier). Conservés : `src/telephone/` (le CTA garde le téléphone 3D), `src/fond/PapierVivant.tsx`, `src/theme.ts`, `src/fontes.ts`, `src/format.ts`, `public/captures/`.
- Inchangé : `src/Root.tsx` ne change que ses imports (`PLANS_15` au lieu de `STATIONS_15`).

### Les 10 plans (ids, frames, source d'image)

| id | frames | durée | type | source écran |
|----|--------|-------|------|--------------|
| foret | 0–105 | 3,5 s | ia | `ia/foret.mp4` |
| duo | 105–180 | 2,5 s | ia | `ia/duo.mp4` |
| sac | 180–225 | 1,5 s | ia | `ia/sac.mp4` |
| preparer | 225–315 | 3 s | ui | 4 captures V12 plein cadre |
| montee | 315–420 | 3,5 s | ia | `ia/montee.mp4` |
| signature | 420–510 | 3 s | sig | `ia/signature.mp4` + `captures/guider.mp4` incrusté |
| ciel | 510–615 | 3,5 s | ia | `ia/ciel.mp4` |
| meteo | 615–690 | 2,5 s | ui | `captures/orage.mp4` plein cadre |
| sommet | 690–795 | 3,5 s | ia | `ia/sommet.mp4` |
| cta | 795–900 | 3,5 s | ui | `captures/cta.mp4` dans le téléphone 3D |

Cut 15 s : foret 75 + duo 60 + signature 105 + meteo 90 + cta 120 = 450.

---

### Task 1: durees.ts V13 + squelette `src/plans/` + purge stations

**Files:**
- Modify: `src/durees.ts`, `src/durees.test.ts`, `src/PromoVideo.tsx`, `src/Root.tsx`, `src/cartons/Legende.tsx`, `scripts/mixage.mjs`
- Create: `src/plans/index.tsx`
- Delete: `src/stations/` (les 7 fichiers)

**Interfaces:**
- Produces: `Plan`/`PLANS`/`PLANS_15`/`TOTAL_FRAMES`(900)/`TOTAL_FRAMES_15`(450)/`plan(plans,id)`/`MICRO_COUPES=[0,23,45,68]`/`reperes(plans)` → `{coupes, microCoupes, quatreMille, souffle, tonnerre, pluie, ctaBadge, ctaAction}` ; type `PlanScene = React.FC<{plan: Plan; plans: readonly Plan[]; format: Format}>` ; registre `SCENES: Record<string, PlanScene>` + `PlanPlaceholder`.
- Règle transverse : les scènes de plan (sauf `cta`) ne lisent JAMAIS `useVideoConfig` pour leur géométrie — elles se dimensionnent en 100 %/cover relatif au parent (prérequis de l'habillage 16:9, Task 9).

- [ ] **Step 1 : réécrire `src/durees.ts`**

```ts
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
```

- [ ] **Step 2 : réécrire `src/durees.test.ts`**

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FPS,
  MICRO_COUPES,
  PLANS,
  PLANS_15,
  TOTAL_FRAMES,
  TOTAL_FRAMES_15,
  plan,
  reperes,
} from "./durees.ts";

test("montage principal : 900 frames = 30 s pile, plans contigus", () => {
  assert.equal(TOTAL_FRAMES, 900);
  assert.equal(TOTAL_FRAMES / FPS, 30);
  let curseur = 0;
  for (const p of PLANS) {
    assert.equal(p.debut, curseur);
    curseur += p.duree;
  }
});

test("cut 15 s : 450 frames pile, foret → duo → signature → meteo → cta", () => {
  assert.equal(TOTAL_FRAMES_15, 450);
  assert.deepEqual(
    PLANS_15.map((p) => p.id),
    ["foret", "duo", "signature", "meteo", "cta"],
  );
});

test("micro-coupes : locales à preparer, dans ses 90 frames", () => {
  const prep = plan(PLANS, "preparer");
  assert.ok(prep);
  assert.equal(prep.duree, 90);
  for (const c of MICRO_COUPES) assert.ok(c >= 0 && c < prep.duree);
});

test("repères : dans les bornes de leur plan, montage principal", () => {
  const r = reperes(PLANS);
  const meteo = plan(PLANS, "meteo");
  const cta = plan(PLANS, "cta");
  assert.ok(meteo && cta);
  assert.equal(r.microCoupes.length, MICRO_COUPES.length);
  assert.ok(r.tonnerre > meteo.debut && r.tonnerre < meteo.debut + meteo.duree);
  assert.ok(r.pluie > r.tonnerre);
  assert.ok(r.ctaBadge > cta.debut && r.ctaAction > r.ctaBadge);
  assert.ok(r.ctaAction < cta.debut + cta.duree);
});

test("repères du cut 15 s : ni micro-coupes, ni quatreMille, ni souffle", () => {
  const r = reperes(PLANS_15);
  assert.deepEqual(r.microCoupes, []);
  assert.equal(r.quatreMille, null);
  assert.equal(r.souffle, null);
  assert.ok(r.tonnerre < TOTAL_FRAMES_15);
});
```

- [ ] **Step 3 : lancer les tests** — `node --test --experimental-strip-types src/durees.test.ts` → 5 PASS (poses.test.ts inchangé passe aussi).
- [ ] **Step 4 : créer `src/plans/index.tsx`** (registre + placeholder ; les vraies scènes remplacent au fil des tâches)

```tsx
import { AbsoluteFill } from "remotion";
import type { Plan } from "../durees";
import { FRAUNCES } from "../fontes";
import type { Format } from "../format";
import { PapierVivant } from "../fond/PapierVivant";
import { CLAIR } from "../theme";

export type PlanScene = React.FC<{
  plan: Plan;
  plans: readonly Plan[];
  format: Format;
}>;

/** Aplat de travail pour les plans pas encore écrits. */
export const PlanPlaceholder: PlanScene = ({ plan }) => (
  <AbsoluteFill>
    <PapierVivant />
    <AbsoluteFill
      style={{
        alignItems: "center",
        justifyContent: "center",
        fontFamily: FRAUNCES,
        fontSize: 64,
        color: CLAIR.ink,
      }}>
      {plan.id}
    </AbsoluteFill>
  </AbsoluteFill>
);

/** Registre id → scène, rempli par les tâches 4 à 7. */
export const SCENES: Record<string, PlanScene> = {};
```

- [ ] **Step 5 : supprimer `src/stations/`** — `git rm -r src/stations` (le CTA sera réécrit en Task 6 dans `src/plans/PlanCta.tsx` ; `src/telephone/` reste).
- [ ] **Step 6 : réécrire `src/PromoVideo.tsx`** (9:16 simple ici — l'habillage 16:9 arrive en Task 9 ; en attendant le 16:9 rend pareil, plein cadre)

```tsx
import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { PLANS, type Plan } from "./durees";
import type { Format } from "./format";
import { CLAIR } from "./theme";
import { SCENES, PlanPlaceholder } from "./plans";
import { Wordmark, Legendes } from "./cartons/Legende";

/**
 * Le montage : chaque plan est une <Sequence> en coupe franche. Paramétré
 * par la liste de plans : montage principal (défaut) et cut 15 s partagent
 * les mêmes scènes.
 */
export const PromoVideo: React.FC<{
  format: Format;
  plans?: readonly Plan[];
  /** Piste masterisée correspondant au montage (scripts/mixage.mjs). */
  audioSrc?: string;
}> = ({ format, plans = PLANS, audioSrc = "audio/mix.m4a" }) => {
  return (
    <AbsoluteFill style={{ backgroundColor: CLAIR.paper }}>
      {plans.map((p) => {
        const Scene = SCENES[p.id] ?? PlanPlaceholder;
        return (
          <Sequence key={p.id} from={p.debut} durationInFrames={p.duree} name={p.id}>
            <Scene plan={p} plans={plans} format={format} />
          </Sequence>
        );
      })}
      <Wordmark plans={plans} />
      <Legendes plans={plans} />
      <Audio src={staticFile(audioSrc)} />
    </AbsoluteFill>
  );
};
```

- [ ] **Step 7 : adapter `src/Root.tsx`** — remplacer les imports/props `STATIONS_15`→`PLANS_15` (defaultProps du cut : `plans: PLANS_15`). Ids et dimensions de compositions inchangés.
- [ ] **Step 8 : recaler `src/cartons/Legende.tsx`** — remplacer les imports (`plan`, `Plan` au lieu de `station`, `Station`), les props `stations`→`plans`, et les LIGNES :

```tsx
const LIGNES: readonly Ligne[] = [
  { planId: "foret", texte: "La montagne, sans réseau ni hasard.", debut: 14, fin: 99 },
  { planId: "preparer", texte: "4 000 sentiers, déjà sur le terrain.", debut: 8, fin: 84 },
  { planId: "signature", texte: "Le dénivelé, en temps réel.", debut: 10, fin: 84 },
  { planId: "meteo", texte: "Météo montagne. Consultable hors ligne.", debut: 8, fin: 69 },
];
```

(interface `Ligne` : renommer `stationId`→`planId`, garder `sous?` pour un usage futur ; la boucle est inchangée hormis les noms.) Le `Wordmark` : même mécanique qu'en V12 mais le fondu s'accroche au plan `meteo` (au lieu d'`orage`) : s'efface sur `[r.tonnerre - 24, r.tonnerre - 4]`, revient au plan suivant (`sommet` en principal, `cta` sur le cut). Le `base = vertical ? width : (height * 9) / 16` (leçon I1) ne change pas.
- [ ] **Step 9 : ajuster `scripts/mixage.mjs` a minima** pour qu'il tourne : imports `PLANS, PLANS_15, FPS, reperes, plan` ; remplacer le bloc grillons/bivouac par rien (la refonte SFX complète arrive en Task 8) ; `ecrireMix(PLANS, "mix.m4a")` / `ecrireMix(PLANS_15, "mix-15.m4a")`.
- [ ] **Step 10 : vérifier** — `npx tsc --noEmit` propre ; `node --test --experimental-strip-types src/` tous PASS ; `npx remotion still Promo-9x16 --frame=450 /tmp/t1.png` rend un placeholder (`signature`).
- [ ] **Step 11 : commit** — `git add -A && git commit -m "feat(promo-video): squelette V13 — 10 plans, registre, purge stations"`

---

### Task 2: Fabrication IA, phase images (CONTRÔLEUR — GATE 1)

**Exécution : contrôleur de session uniquement** (MCP Higgsfield + gate utilisateur). Aucun code.

**Files:**
- Create: `ia/journal.md` (prompts, job_ids, coûts, décisions — commité), `ia/images-cles/fiche-duo.png` + `ia/images-cles/<id>.png` pour duo, sac, montee, signature, ciel, sommet (images validées, commitées). Le plan `foret` n'a pas d'image-clé (text-to-video direct, validé par le clip test).

**Interfaces:**
- Produces: pour chaque image validée, le `job_id` Higgsfield (dans `ia/journal.md`) — Task 3 les passe en `start_image`.

- [ ] **Step 1 : vérifier le solde** — `mcp__higgsfield__balance` ≥ 200 crédits. Sinon STOP : demander la recharge à l'utilisateur (décidée au brainstorming, ~250 crédits).
- [ ] **Step 2 : fiche personnages** — `generate_image` nano_banana_pro, `aspect_ratio 3:4`, `resolution 2k` :

> Character reference sheet, two hikers standing side by side, full body, photorealistic. Left: a woman in her early thirties, dark hair in a low bun, burnt-orange softshell hiking jacket, charcoal hiking pants, forest-green 38-liter backpack. Right: a man in his mid-thirties, short brown hair, light stubble, sage-green technical fleece, navy hiking pants, rust-orange 45-liter backpack. Both wear trail running shoes. Neutral light grey background, soft even daylight, sharp detail, no text, no watermark.

Retakes à 2 crédits jusqu'à une fiche nette (visages ordinaires, tenues bien différenciées — la veste orange brûlé est le rappel blaze de la DA).
- [ ] **Step 3 : les 6 images-clés** — `generate_image` nano_banana_pro, `aspect_ratio 9:16`, `resolution 2k`, `medias: [{value: <job_id fiche>, role: "image"}]` (nano_banana_pro n'accepte qu'UNE référence : la fiche porte les deux personnages). Prompts (préfixer chacun de « Same two hikers as the reference image. ») :
  - **duo** : Wide shot from behind: the two hikers pause on a rocky trail at the edge of a spruce forest, looking up at a massive snow-capped granite mountain in the distance, morning golden light. The woman holds a smartphone in her right hand at hip level, screen not visible. Photorealistic, no text.
  - **sac** : Overhead close-up of hands packing a hiking backpack on a wooden floor, warm evening lamp light: rolling a fleece into the open forest-green backpack, a water bottle and a paper topographic map beside it. No faces visible, photorealistic, no text.
  - **montee** : Low three-quarter back angle: the two hikers climbing a steep alpine trail in stride, morning light, the valley opening far below, a sharp ridge ahead. Energetic posture, mid-step. Photorealistic, no text.
  - **signature** : Over-the-shoulder shot on a climbing trail: the woman's hand holds a smartphone perfectly straight in the foreground, screen completely black and turned off, filling about one third of the frame height, fully visible. Steep sunlit trail softly blurred in the background. Photorealistic, no text.
  - **ciel** : The two hikers on an exposed grassy ridge stop and turn: dark storm clouds building fast over the peaks behind them, wind in their jackets, dramatic shift of light, the valley below already in shadow. Wide shot, photorealistic, no text.
  - **sommet** : The two hikers reach a summit cairn in warm golden light just after a storm cleared, one raising a trekking pole in victory, seen from three-quarter back, wisps of mist, a sea of alpine peaks around. Wide shot, photorealistic, no text.
- [ ] **Step 4 : itérer au stade image** (cohérence tenues/sacs, pas de gros plan visage, cadres 9:16 propres), télécharger les retenues dans `ia/images-cles/`, consigner chaque essai dans `ia/journal.md` (prompt exact, job_id, coût, retenu/rejeté + raison).
- [ ] **Step 5 : GATE 1** — présenter la planche contact (fiche + 6 images, `open` des fichiers) à l'utilisateur. **STOP jusqu'à validation explicite.** Retakes demandés → step 3.
- [ ] **Step 6 : commit** — `git add ia && git commit -m "feat(promo-video): fiche duo + 6 images-clés validées (gate 1)"`

---

### Task 3: Fabrication IA, phase vidéo + upscale 30 fps (CONTRÔLEUR)

**Exécution : contrôleur de session uniquement.**

**Files:**
- Create: `public/ia/foret.mp4`, `duo.mp4`, `sac.mp4`, `montee.mp4`, `signature.mp4`, `ciel.mp4`, `sommet.mp4` (commités) ; `ia/journal.md` complété.

**Interfaces:**
- Consumes: job_ids des images validées (Task 2).
- Produces: 7 clips muets h264 yuv420p ≥1080×1920, 30 fps exactement — les scènes Remotion (Tasks 4-7) les lisent par `staticFile("ia/<id>.mp4")`.

- [ ] **Step 1 : préflight** — `generate_video` `get_cost:true` pour chaque config avant de générer (les coûts varient avec la durée).
- [ ] **Step 2 : générer les 7 clips** — `cinematic_studio_video_v2`, `aspect_ratio 9:16`, `sound: "off"`, `mode: "std"`, `medias: [{value: <job_id image-clé>, role: "start_image"}]` (sauf foret : text-to-video). Configs et prompts :
  - **foret** (5 s, `genre action`, `speedramp speedup`, sans image) : reprendre le prompt du clip test validé en le durcissant — Cinematic FPV drone shot accelerating hard through a dense alpine spruce forest, camera weaving fast between trunks, dappled golden morning light, volumetric rays. The camera bursts out of the treeline at speed and reveals a massive snow-capped granite mountain towering above a green valley. High energy, photorealistic, no people, no text.
  - **duo** (4 s, `genre spectacle`, `speedramp auto`) : Slow push-in toward the two hikers from behind; wind moves the trees; the woman lifts the phone slightly as both look up at the peak. Natural motion, photorealistic.
  - **sac** (3 s, `genre intimate`, `speedramp speedup`) : Fast energetic hands packing the backpack: fleece pressed in, straps pulled tight, bottle clipped on, quick confident movements, static overhead camera. Photorealistic.
  - **montee** (5 s, `genre action`, `speedramp speedup`) : Handheld tracking shot following the two hikers climbing at a strong rhythm, boots hitting rock, camera slightly shaky with energy, the valley dropping away behind them. Photorealistic.
  - **signature** (4 s, `genre intimate`, `speedramp auto`) : The hand keeps holding the phone steady and straight, gentle natural walking sway, the blurred trail flowing behind; the screen stays black, turned off and fully visible the whole time. Photorealistic.
  - **ciel** (5 s, `genre suspense`, `speedramp auto`) : Storm clouds race and boil over the ridge in accelerated motion, the light drops, wind whips the hikers' jackets as they stop and look back. Photorealistic.
  - **sommet** (5 s, `genre spectacle`, `speedramp impact`) : The two hikers take the final steps to the summit cairn, one raises a trekking pole in victory, the camera rises past them, golden light flaring as mist clears over a sea of peaks. Photorealistic.
- [ ] **Step 3 : juger chaque clip par PAIRES de frames** (télécharger, `ffmpeg -ss` à 2-3 instants ; vérifier mouvement réel, pas d'artefacts, cohérence tenues). Budget : ~2 essais/plan ; si un plan résiste après 2 essais Cinema Studio, joker `seedance_2_5` (32,5 crédits, préflight d'abord, `medias` rôle selon `models_explore action:get`). Tout consigner dans `ia/journal.md`.
- [ ] **Step 4 : upscale des 7 retenus** — `upscale_video` `{provider: "bytedance", video_id: <job_id>, width: 720, height: 1280, resolution: "1080p", fps: 30, preset: "aigc"}` (adapter width/height si le clip source diffère — les vérifier au ffprobe). Noter le coût réel du premier upscale dans `ia/journal.md` avant de lancer les 6 autres (pas de préflight possible ; si > 10 crédits/clip, s'arrêter et re-budgéter avec l'utilisateur).
- [ ] **Step 5 : normaliser et commiter** — pour chaque clip : `curl -sS -o /tmp/<id>-up.mp4 "<result_url>"` puis `ffmpeg -y -i /tmp/<id>-up.mp4 -an -c:v libx264 -crf 16 -pix_fmt yuv420p -r 30 public/ia/<id>.mp4`. Vérifier : `ffprobe -v error -select_streams v:0 -show_entries stream=width,height,r_frame_rate,duration -of csv=p=0 public/ia/*.mp4` → `30/1` partout, ≥1080 de large, durées ≥ durée du plan + 0,3 s. Paires de frames sur chaque fichier FINAL.
- [ ] **Step 6 : commit** — `git add public/ia ia/journal.md && git commit -m "feat(promo-video): 7 clips IA upscalés 30 fps (V13 T3)"`

---

### Task 4: Les 6 plans IA dans Remotion

**Files:**
- Create: `src/plans/PlanIa.tsx`
- Modify: `src/plans/index.tsx`

**Interfaces:**
- Consumes: `public/ia/*.mp4` (Task 3), `PlanScene` (Task 1).
- Produces: `PlanIa` (composant réutilisé par la Task 5 pour `meteo`) ; entrées `foret|duo|sac|montee|ciel|sommet` du registre `SCENES`.

- [ ] **Step 1 : écrire `src/plans/PlanIa.tsx`**

```tsx
import { OffthreadVideo, staticFile } from "remotion";
import { FPS } from "../durees";

/**
 * Un plan en prise de vues (IA ou capture) plein cadre : la vidéo porte
 * son propre mouvement, la scène ne fait que la cadrer en cover. AUCUN
 * useVideoConfig ici : le dimensionnement est 100 % relatif au parent
 * (prérequis de l'habillage 16:9 — le master y est rendu à l'échelle).
 */
export const PlanIa: React.FC<{
  /** Chemin sous public/, ex. "ia/foret.mp4". */
  src: string;
  /** Décalage de lecture dans le clip, en secondes. */
  depuisSeconde?: number;
}> = ({ src, depuisSeconde = 0 }) => (
  <OffthreadVideo
    src={staticFile(src)}
    muted
    startFrom={Math.round(depuisSeconde * FPS)}
    style={{ width: "100%", height: "100%", objectFit: "cover" }}
  />
);
```

- [ ] **Step 2 : brancher le registre** — dans `src/plans/index.tsx` :

```tsx
import { PlanIa } from "./PlanIa";

const planVideo = (src: string, depuisSeconde = 0): PlanScene => {
  const Scene: PlanScene = () => <PlanIa src={src} depuisSeconde={depuisSeconde} />;
  return Scene;
};

export const SCENES: Record<string, PlanScene> = {
  foret: planVideo("ia/foret.mp4"),
  duo: planVideo("ia/duo.mp4"),
  sac: planVideo("ia/sac.mp4"),
  montee: planVideo("ia/montee.mp4"),
  ciel: planVideo("ia/ciel.mp4"),
  sommet: planVideo("ia/sommet.mp4"),
};
```

- [ ] **Step 3 : caler les `depuisSeconde`** — rendre la plage de chaque plan (`npx remotion render Promo-9x16 --frames=<debut>-<fin> --scale 0.5 --crf 28 /tmp/plan-<id>.mp4`) ; si un clip démarre mou (frame quasi fixe en tête), monter son `depuisSeconde` par pas de 0,3 s en gardant `durée clip − depuisSeconde ≥ durée plan + 0,2 s`.
- [ ] **Step 4 : vérifier le mouvement par PAIRES** — pour chaque plan IA, deux stills du même plan (`--frame=debut+5` et `debut+duree-10`) : images nettement différentes.
- [ ] **Step 5 : vérifs et commit** — `npx tsc --noEmit` ; tests OK ; `git add -A && git commit -m "feat(promo-video): 6 plans IA plein cadre (V13 T4)"`

---

### Task 5: Plans UI — montage éclair `preparer` + vigilance `meteo`

**Files:**
- Create: `src/plans/PlanPreparer.tsx`, `src/plans/PlanMeteo.tsx`
- Modify: `src/plans/index.tsx` (deux entrées de registre)

**Interfaces:**
- Consumes: `PlanIa` (Task 4), `MICRO_COUPES`/`reperes` (Task 1), captures V12 (`public/captures/prep-*.mp4`, `orage.mp4`).
- Produces: entrées `preparer` et `meteo` du registre.

- [ ] **Step 1 : `src/plans/PlanPreparer.tsx`** — montage éclair plein cadre, une `<Sequence>` par micro-plan (leçon C1 : `<OffthreadVideo>` lit la timeline de la Sequence englobante) :

```tsx
import { Sequence, useCurrentFrame } from "remotion";
import { MICRO_COUPES } from "../durees";
import { PlanIa } from "./PlanIa";
import type { PlanScene } from "./index";

/**
 * Le montage éclair UI : 4 micro-coupes de ~22 f plein cadre —
 * carte → filtres → checklist → hors-ligne. Captures V12 réutilisées.
 * depuisSeconde du plan hors-ligne : 1.0 — leçon V12 (revue finale C1),
 * ne pas baisser sans re-vérifier le rendu à l'image.
 */
const MICROS: readonly { src: string; depuisSeconde: number }[] = [
  { src: "captures/prep-carte.mp4", depuisSeconde: 0.3 },
  { src: "captures/prep-filtres.mp4", depuisSeconde: 0.3 },
  { src: "captures/prep-checklist.mp4", depuisSeconde: 0.3 },
  { src: "captures/prep-horsligne.mp4", depuisSeconde: 1.0 },
];

export const PlanPreparer: PlanScene = ({ plan }) => {
  const frame = useCurrentFrame();
  const index = Math.min(
    MICROS.length - 1,
    MICRO_COUPES.filter((c) => frame >= c).length - 1,
  );
  const micro = MICROS[index];
  if (!micro) return null;
  const debut = MICRO_COUPES[index] ?? 0;
  const duree = (MICRO_COUPES[index + 1] ?? plan.duree) - debut;
  return (
    <Sequence from={debut} durationInFrames={duree} name={`micro-${index}`}>
      <PlanIa src={micro.src} depuisSeconde={micro.depuisSeconde} />
    </Sequence>
  );
};
```

- [ ] **Step 2 : `src/plans/PlanMeteo.tsx`** — vigilance plein cadre + secousse au tonnerre (déterministe, sans random) :

```tsx
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { reperes } from "../durees";
import { PlanIa } from "./PlanIa";
import type { PlanScene } from "./index";

/**
 * La vigilance météo plein cadre (capture V12 orage.mp4, calée sur
 * l'écran d'alerte) ; secousse brève à r.tonnerre — impulsion amortie,
 * fréquences fixes (déterministe au rendu).
 */
export const PlanMeteo: PlanScene = ({ plan, plans }) => {
  const frame = useCurrentFrame();
  const local = frame; // la Sequence du plan remet la frame à zéro
  const tonnerreLocal = reperes(plans).tonnerre - plan.debut;
  const depuis = local - tonnerreLocal;
  const force =
    depuis >= 0
      ? interpolate(depuis, [0, 14], [1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : 0;
  const dx = Math.sin(depuis * 2.7) * 14 * force;
  const dy = Math.cos(depuis * 3.4) * 9 * force;
  return (
    <AbsoluteFill style={{ transform: `translate(${dx}px, ${dy}px) scale(${1 + 0.015 * force})` }}>
      <PlanIa src="captures/orage.mp4" depuisSeconde={3.5} />
    </AbsoluteFill>
  );
};
```

- [ ] **Step 3 : registre** — ajouter `preparer: PlanPreparer, meteo: PlanMeteo` dans `SCENES`.
- [ ] **Step 4 : caler `depuisSeconde` de `orage.mp4`** — stills à `meteo.debut+5` et `+70` : l'écran de vigilance météo doit être lisible sur toute la fenêtre (le clip fait 7,27 s ; ajuster 3.5 par pas de 0,5 pour tomber sur la vigilance plein écran, hors phase de plongée V12). Micro-coupes : 4 stills (un par micro-plan) + PAIRE sur checklist (la coche doit progresser).
- [ ] **Step 5 : vérifs et commit** — `npx tsc --noEmit` ; `git add -A && git commit -m "feat(promo-video): plans UI preparer + meteo plein cadre (V13 T5)"`

---

### Task 6: PlanCta (adapté de la V12, mentions V13)

**Files:**
- Create: `src/plans/PlanCta.tsx`
- Modify: `src/plans/index.tsx` (entrée `cta`)

**Interfaces:**
- Consumes: `src/telephone/{Telephone,Ecran,poses}` (conservés), `reperes` (Task 1).
- Produces: entrée `cta` du registre. Seule scène autorisée à lire `useVideoConfig` (elle est rendue hors master en 16:9, Task 9).

- [ ] **Step 1 : écrire `src/plans/PlanCta.tsx`** — reprise du `StationCta` V12 (validé au pixel) avec exactement trois changements : la signature (`{plan, plans, format}` au lieu de `{station, stations, format}` ; `badge = r.ctaBadge - plan.debut`, `action = r.ctaAction - plan.debut`), les imports (`../durees` : `reperes` ; le type vient de `./index`), et les MENTIONS :

```tsx
const MENTIONS =
  "Météo-France AROME & ARPEGE · OpenStreetMap · Plan IGN Géoplateforme · " +
  "Norme DIN 33466 / Vallée de Chamonix — zone pilote · " +
  "Séquences paysages générées par IA.";
```

Le reste du composant est repris à l'identique du `StationCta` V12 (poses ARRIVEE/FACE avec y proportionnel en 16:9, `base = vertical ? width : (height * 9) / 16`, badge « Gratuite sur iOS — bientôt sur Android », action « Téléchargez-la avant votre prochaine rando. », claque spring + onde blaze, `Ecran src="captures/cta.mp4" depuisSeconde={0.5}`, `Telephone largeur={width * (vertical ? 0.34 : 0.13)}`) — le récupérer depuis git : `git show promo-video-v12:tooling/promo-video/src/stations/StationCta.tsx`.
- [ ] **Step 2 : registre** — `cta: PlanCta`.
- [ ] **Step 3 : vérifier** — stills 9:16 à `cta.debut+40` et `+95` : badge/action/mentions lisibles, dernière frame stable, mentions SANS bivouac AVEC « Séquences paysages générées par IA. », bloc texte au-dessus de height×0,845.
- [ ] **Step 4 : commit** — `git add -A && git commit -m "feat(promo-video): PlanCta V13 — mentions IA, bivouac retiré (V13 T6)"`

---

### Task 7: Plan signature — le dénivelé en temps réel composité

**Files:**
- Create: `src/plans/PlanSignature.tsx`
- Modify: `src/plans/index.tsx` (entrée `signature`)

**Interfaces:**
- Consumes: `PlanIa` (fond `ia/signature.mp4`), `captures/guider.mp4`, `FPS` (Task 1).
- Produces: entrée `signature` du registre.

- [ ] **Step 1 : écrire `src/plans/PlanSignature.tsx`**

```tsx
import { AbsoluteFill, OffthreadVideo, interpolate, staticFile, useCurrentFrame } from "remotion";
import { FPS } from "../durees";
import { PlanIa } from "./PlanIa";
import type { PlanScene } from "./index";

/**
 * Le plan signature : l'UI réelle du guidage (dénivelé en temps réel)
 * incrustée dans le téléphone tenu du clip IA. Calage MANUEL : keyframes
 * en fractions du cadre (cx, cy = centre de l'écran du téléphone ;
 * w = largeur de l'écran en fraction de la largeur du cadre ; rot en
 * degrés), interpolées linéairement — à ajuster à l'image sur le clip
 * définitif. REPLI (spec) : si le clip bouge trop pour être calé,
 * remplacer le corps par `<PlanIa src="captures/guider.mp4" depuisSeconde={1}/>`
 * (insert UI classique) et le noter au rapport.
 */
interface Cle { f: number; cx: number; cy: number; w: number; rot: number }
const CALAGE: readonly Cle[] = [
  { f: 0, cx: 0.5, cy: 0.46, w: 0.34, rot: 0 },
  { f: 45, cx: 0.5, cy: 0.46, w: 0.34, rot: 0 },
  { f: 90, cx: 0.5, cy: 0.46, w: 0.34, rot: 0 },
];

function cale(frame: number): Cle {
  const fs = CALAGE.map((c) => c.f);
  const lit = (sel: (c: Cle) => number) =>
    interpolate(frame, fs, CALAGE.map(sel), {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  return { f: frame, cx: lit((c) => c.cx), cy: lit((c) => c.cy), w: lit((c) => c.w), rot: lit((c) => c.rot) };
}

/** Ratio hauteur/largeur de l'écran incrusté (capture 1080×2348). */
const RATIO_ECRAN = 2348 / 1080;

export const PlanSignature: PlanScene = () => {
  const frame = useCurrentFrame();
  const c = cale(frame);
  return (
    <AbsoluteFill>
      <PlanIa src="ia/signature.mp4" />
      <div
        style={{
          position: "absolute",
          left: `${(c.cx - c.w / 2) * 100}%`,
          top: `${c.cy * 100}%`,
          width: `${c.w * 100}%`,
          transform: `translateY(-50%) rotate(${c.rot}deg)`,
          aspectRatio: `1 / ${RATIO_ECRAN}`,
          borderRadius: "8% / 4%",
          overflow: "hidden",
          boxShadow: "0 0 24px rgba(0,0,0,0.35)",
        }}>
        <OffthreadVideo
          src={staticFile("captures/guider.mp4")}
          muted
          startFrom={Math.round(1.0 * FPS)}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </div>
    </AbsoluteFill>
  );
};
```

- [ ] **Step 2 : registre** — `signature: PlanSignature`.
- [ ] **Step 3 : caler à l'image** — 5 stills du plan (`debut+2`, `+22`, `+45`, `+67`, `+88`) ; relever la position réelle de l'écran noir du clip IA à chaque instant et remplir `CALAGE` (autant de clés que nécessaire, pas seulement 3). Puis rendu de plage complet `--frames=420-510` : l'incrustation doit coller au téléphone sans « nager ».
- [ ] **Step 4 : décision repli** — si après 3 itérations de calage l'incrustation nage encore : appliquer le repli documenté dans le commentaire (insert plein cadre `captures/guider.mp4`), le consigner.
- [ ] **Step 5 : vérifs et commit** — `npx tsc --noEmit` ; PAIRE de frames (le dénivelé affiché doit changer entre `debut+10` et `debut+80`) ; `git add -A && git commit -m "feat(promo-video): plan signature composité (V13 T7)"`

---

### Task 8: Musique énergique + mixage V13 (CONTRÔLEUR — mini-gate écoute)

**Exécution : contrôleur de session** (choix musical de l'utilisateur).

**Files:**
- Modify: `scripts/mixage.mjs`, `public/audio/musique.mp3` (remplacée)
- Create: `public/audio/sfx/oiseaux.mp3`, `public/audio/sfx/pas.mp3`

**Interfaces:**
- Consumes: `reperes()`/`PLANS`/`PLANS_15` (Task 1).
- Produces: `public/audio/mix.m4a` (30,0 s) + `mix-15.m4a` (15,0 s), consommés par `PromoVideo` (déjà branchés).

- [ ] **Step 1 : présélection musicale** — télécharger 3 pistes Mixkit énergiques (mixkit.co/free-stock-music/, tags upbeat/energetic/percussion ; critères : intro qui accroche < 2 s, percussions nettes, build-up exploitable vers 20 s pour l'orage, ≥ 35 s, licence Mixkit) dans le scratchpad, les faire écouter (`open`), **STOP jusqu'au choix utilisateur**, copier l'élue vers `public/audio/musique.mp3`.
- [ ] **Step 2 : SFX manquants** — télécharger sur mixkit.co (SFX gratuits) : oiseaux de forêt (~4 s) → `public/audio/sfx/oiseaux.mp3` ; pas de marche sur sentier/gravier (~4 s) → `public/audio/sfx/pas.mp3`.
- [ ] **Step 3 : refondre le bloc SFX d'`ecrireMix`** dans `scripts/mixage.mjs` (la synthèse riser/boom/thump/tonnerre/pluie et la mécanique ffmpeg sont inchangées ; le bloc grillons V12 disparaît) :

```js
  const sfx = [];
  // Coupes franches : un thump par début de plan.
  for (const debutF of r.coupes) {
    sfx.push({ fichier: "thump.wav", debutF, dureeS: 0.45, vol: 0.4, fondu: 0.01 });
  }
  // Micro-coupes du montage éclair (la première EST une coupe : déjà servie).
  for (const debutF of r.microCoupes.slice(1)) {
    sfx.push({ fichier: "thump.wav", debutF, dureeS: 0.45, vol: 0.22, fondu: 0.01 });
  }
  // Ouverture : oiseaux de forêt sous la musique.
  sfx.push({ fichier: "oiseaux.mp3", debutF: 4, dureeS: 3.2, vol: 0.22, fondu: 0.6 });
  // Accent doux à l'apparition de « 4 000 sentiers ».
  if (r.quatreMille !== null) {
    sfx.push({ fichier: "boom.wav", debutF: r.quatreMille, dureeS: 1.6, vol: 0.3, fondu: 0.01 });
  }
  // La montée : pas sur le sentier (montage principal seulement).
  if (r.souffle !== null) {
    sfx.push({ fichier: "pas.mp3", debutF: r.souffle, dureeS: 3.2, vol: 0.24, fondu: 0.5 });
  }
  // Météo : riser → tonnerre (pic du film) → nappe de pluie sous la musique.
  sfx.push({ fichier: "riser.wav", debutF: Math.max(0, r.tonnerre - 31), dureeS: 1.05, vol: 0.45, fondu: 0.08 });
  sfx.push({ fichier: "tonnerre.wav", debutF: r.tonnerre, dureeS: 3.2, vol: 0.55, fondu: 0.01 });
  sfx.push({ fichier: "pluie.wav", debutF: r.pluie, dureeS: 3.5, vol: 0.25, fondu: 0.8 });
  // CTA : la claque du badge, le clic de l'action.
  sfx.push({ fichier: "thump.wav", debutF: r.ctaBadge, dureeS: 0.45, vol: 0.5, fondu: 0.01 });
  sfx.push({ fichier: "clic.mp3", debutF: r.ctaAction, dureeS: 0.35, vol: 0.3 });
```

- [ ] **Step 4 : générer et vérifier** — `npm run mix` ; `ffprobe` : mix.m4a = 30,0 s, mix-15.m4a = 15,0 s ; relancer `npm run mix` et comparer les tailles (déterminisme) ; écouter les deux (`open`) : tonnerre au bon endroit (21,5 s), pas de clip.
- [ ] **Step 5 : commit** — `git add -A && git commit -m "feat(promo-video): musique énergique + mixage V13 (T8)"`

---

### Task 9: Habillage 16:9 + vérification cut 15 s

**Files:**
- Modify: `src/PromoVideo.tsx`

**Interfaces:**
- Consumes: tout le registre (Tasks 4-7), `DIMENSIONS` (`src/format.ts`).
- Produces: `Promo-16x9` rend le master vertical centré sur le papier, CTA natif plein cadre.

- [ ] **Step 1 : réécrire `src/PromoVideo.tsx`** avec l'habillage :

```tsx
import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { PLANS, type Plan } from "./durees";
import { DIMENSIONS, type Format } from "./format";
import { CLAIR } from "./theme";
import { PapierVivant } from "./fond/PapierVivant";
import { SCENES, PlanPlaceholder } from "./plans";
import { Wordmark, Legendes } from "./cartons/Legende";

/**
 * Le montage : chaque plan est une <Sequence> en coupe franche.
 * 9:16 : les scènes remplissent le cadre. 16:9 : HABILLAGE du master
 * vertical (spec) — le montage 9:16 est rendu dans un volet centré à
 * l'échelle 0,5625 sur le fond papier ; seul le CTA (déjà nativement
 * 16:9) se rend plein cadre. Wordmark et légendes restent à l'échelle
 * de la composition dans les deux formats.
 */
export const PromoVideo: React.FC<{
  format: Format;
  plans?: readonly Plan[];
  audioSrc?: string;
}> = ({ format, plans = PLANS, audioSrc = "audio/mix.m4a" }) => {
  const sequences = (filtre: (p: Plan) => boolean) =>
    plans.filter(filtre).map((p) => {
      const Scene = SCENES[p.id] ?? PlanPlaceholder;
      return (
        <Sequence key={p.id} from={p.debut} durationInFrames={p.duree} name={p.id}>
          <Scene plan={p} plans={plans} format={format} />
        </Sequence>
      );
    });

  if (format === "16x9") {
    const master = DIMENSIONS["9x16"];
    const cadre = DIMENSIONS["16x9"];
    const echelle = cadre.hauteur / master.hauteur; // 0,5625
    const largeurVolet = master.largeur * echelle; // 607,5
    return (
      <AbsoluteFill style={{ backgroundColor: CLAIR.paper }}>
        <PapierVivant />
        <div
          style={{
            position: "absolute",
            top: 0,
            left: (cadre.largeur - largeurVolet) / 2,
            width: largeurVolet,
            height: cadre.hauteur,
            overflow: "hidden",
            boxShadow: `0 0 0 2px ${CLAIR.contour}, 0 18px 60px rgba(30,58,43,0.18)`,
          }}>
          <div
            style={{
              width: master.largeur,
              height: master.hauteur,
              transform: `scale(${echelle})`,
              transformOrigin: "top left",
            }}>
            {sequences((p) => p.id !== "cta")}
          </div>
        </div>
        {sequences((p) => p.id === "cta")}
        <Wordmark plans={plans} />
        <Legendes plans={plans} />
        <Audio src={staticFile(audioSrc)} />
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{ backgroundColor: CLAIR.paper }}>
      {sequences(() => true)}
      <Wordmark plans={plans} />
      <Legendes plans={plans} />
      <Audio src={staticFile(audioSrc)} />
    </AbsoluteFill>
  );
};
```

- [ ] **Step 2 : vérifier le 16:9** — stills à f=50 (foret dans le volet + wordmark), f=450 (signature), f=650 (météo + légende dans la marge basse pleine largeur), f=850 (CTA plein cadre natif, AUCUN volet visible dessous) ; le PlanCta rend son propre `PapierVivant` plein cadre qui recouvre le volet — vérifier au still qu'aucun bord du volet ne dépasse pendant le CTA.
- [ ] **Step 3 : vérifier le cut 15 s** — stills à f=10 (foret), f=200 (signature), f=380 (météo) ; `reperes(PLANS_15).tonnerre` = 270 : PAIRE f=268/f=275 (secousse visible).
- [ ] **Step 4 : vérifs et commit** — `npx tsc --noEmit` ; tests ; `git add -A && git commit -m "feat(promo-video): habillage 16:9 du master vertical (V13 T9)"`

---

### Task 10: Garde-fous + aperçus (GATE 2)

**Files:** aucun changement de code attendu (corrections éventuelles seulement). Sorties : `out/apercu-9x16.mp4`, `out/apercu-16x9.mp4`, `out/apercu-15s-9x16.mp4` (non commitées, `out/` est ignoré).

- [ ] **Step 1 : garde-fous par grep** (depuis `tooling/promo-video`) — chacun doit être vide ou exact :
  - emojis : `grep -rInP '[\x{1F300}-\x{1FAFF}\x{2600}-\x{27BF}]' src scripts` → rien ;
  - verbatims (occurrence exacte, 1 fois chacun) : `grep -rn "Gratuite sur iOS — bientôt sur Android" src` ; idem « Téléchargez-la avant votre prochaine rando. », « Séquences paysages générées par IA. », les 4 légendes ;
  - interdits : `grep -rn "Math.random\|Date.now" src scripts` → rien ; `grep -rn "filter:" src` → rien ; `grep -rn "bivouac" src` → rien (le mot a disparu avec le caveat) ;
  - « gratuit pour toujours » et toute date Android : absents.
- [ ] **Step 2 : batterie technique** — `npx tsc --noEmit` ; `node --test --experimental-strip-types src/` ; `npm run mix` puis `git status` propre (mix déterministe déjà commité).
- [ ] **Step 3 : rendre les 3 aperçus** — `npx remotion render Promo-9x16 --scale 0.5 --crf 23 out/apercu-9x16.mp4` (idem `Promo-16x9`, `Promo-15s-9x16`) ; ffprobe : 30,03 s / 30,03 s / 15,03 s environ, audio aac présent.
- [ ] **Step 4 : auto-contrôle** — relire ~10 frames réparties (dont les PAIRES : checklist qui se coche, dénivelé qui grimpe, secousse tonnerre) avant de présenter.
- [ ] **Step 5 : GATE 2** — présenter les 3 chemins à l'utilisateur avec les points à juger (énergie du montage, lisibilité du plan signature, la nouvelle musique). **STOP : aucun rendu `--crf 16` sans feu vert explicite.** Retouches → itérer puis re-gate.

---

### Task 11: Rendus finaux + documentation (après feu vert explicite du gate 2)

**Files:**
- Modify: `CLAUDE.md` (section « Vidéo promo »), mémoire persistante `promo-video-workflow.md`
- Sorties : `out/promo-9x16.mp4`, `out/promo-16x9.mp4`, `out/promo-15s-9x16.mp4`

- [ ] **Step 1 : rendus finaux** — `npm run render:9x16 && npm run render:16x9 && npm run render:15s` (vérifier que les scripts npm pointent crf 16 ; sinon `npx remotion render <compo> --crf 16 out/<nom>.mp4`) ; ffprobe les trois (durées, 1080×1920 / 1920×1080, aac).
- [ ] **Step 2 : CLAUDE.md** — réécrire la section « Vidéo promo (`tooling/promo-video`) » : V13 « On les suit » (30 s, 10 plans, prises de vues IA Higgsfield + UI réelle, 9:16 master + 16:9 habillage + cut 15 s), pipeline `ia/` (journal, images-clés, `public/ia/`), `durees.ts` → `PLANS`/`reperes()`, mention « Séquences paysages générées par IA », gates de production, commandes inchangées.
- [ ] **Step 3 : mémoire persistante** — mettre à jour `promo-video-workflow.md` : V13 livrée (pivot IA après rejet V12), pipeline images-clés→vidéo→upscale 30 fps, pièges à retenir (coûts par modèle, itérer sur l'image, upscale sans préflight, `<Sequence>` par micro-plan, paires de frames, prompts anglais, duo jamais en gros plan, flag « contenu IA » à cocher à la publication).
- [ ] **Step 4 : commit final** — `git add -A && git commit -m "feat(promo-video): V13 « On les suit » — rendus finaux + docs"`. **Ne pas pousser, ne pas fusionner** sans demande explicite.
