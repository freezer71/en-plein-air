# Vidéo promo V11 « La carte qui voit » — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** Remplacer la vidéo promo V10.2 par la V11 « carte vivante » : un seul vol de caméra au-dessus d'une carte topo stylisée qui raconte « une rando, un orage » en trois actes, finale 4 000 sentiers + CTA.

**Architecture :** Un unique composant-film (`FilmCarte`) rendu sur toute la durée (plus de `<Sequence>` par scène) : il dérive toutes ses phases des chapitres de `durees.ts` et pilote une caméra continue (`CameraVue`) au-dessus d'un monde SVG 4096×4096 (`src/carte/`). Les repères temporels (`reperes()`) sont l'unique source de synchro entre scènes et mixage audio.

**Tech stack :** Remotion 4.0.507, projet npm autonome (`tooling/promo-video`, **jamais pnpm**), ffmpeg pour le mix, `node --experimental-strip-types --test` pour les utilitaires purs.

**Spec :** `docs/superpowers/specs/2026-08-11-promo-video-v11-design.md`.

## Global Constraints

- Tout en français : identifiants de copie, commentaires, logs.
- Zéro emoji ; pictogrammes uniquement via `src/ui/icones.tsx` (copie du registre `UI_ICONS`).
- Aucun `filter` CSS sous la caméra ; aucun `Math.random()` / `Date.now()` dans les composants (rendu Remotion déterministe) — les irrégularités viennent de fonctions sinusoïdales seedées.
- Palette DA : papier `#faf6ea`, encre `#1e3a2b`, blaze `#c0331b` **réservé au sentier et accents**, or `#eec25c` ; Fraunces (display) + Archivo (body) via `src/fontes.ts`.
- Garde-fous éditoriaux (verbatim) : badge CTA « Gratuite sur iOS — bientôt sur Android » ; action « Téléchargez-la avant votre prochaine rando. » ; carton preuve « 4 000 sentiers, déjà sur le terrain. » ; zone pilote Chamonix + attributions Météo-France (AROME/ARPEGE) · OSM · Plan IGN · DIN 33466 au CTA ; caveat bivouac à l'écran ; orage sobre (pas d'éclair au sol, aucune promesse de sécurité).
- `src/durees.ts` ne doit JAMAIS importer `remotion` ni React (chargé par Node strip-types via `scripts/mixage.mjs`).
- Après tout changement de durées/beats : relancer `node --experimental-strip-types scripts/mixage.mjs` avant un rendu.
- Aperçus de validation : `--codec h264 --scale 0.5 --crf 23`. **Aucun rendu final (`--crf 16`) avant validation utilisateur des aperçus.** Jamais de `git push` sans accord explicite.
- `cd /Users/tharsan/Workspace/koumalabs/en-plein-air/tooling/promo-video` avant toute commande npm/npx (piège connu : un `cd out/` résiduel fait écrire dans `out/out/`).

---

### Task 1 : Sauvegarder la V10.2

**Files :** aucun nouveau — commit de l'état courant de `tooling/promo-video`.

- [ ] **Step 1 : committer l'état courant**

```bash
cd /Users/tharsan/Workspace/koumalabs/en-plein-air
git add tooling/promo-video
git commit -m "feat(promo-video): V10.2 — hook recalibré, cut 15 s, payoff, physique détendue

État final de la direction « UI plein cadre » avant la refonte V11
« carte vivante » (spec docs/superpowers/specs/2026-08-11).

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

- [ ] **Step 2 : vérifier que l'arbre est propre**

Run : `git status --short tooling/promo-video` — attendu : vide.

---

### Task 2 : Bascule du squelette V11 (build vert en permanence)

**Files :**
- Modify : `src/durees.ts` (nouvelles défs + `reperes()`, suppression de `beatsAube`)
- Create : `src/scenes/FilmCarte.tsx` (stub), `src/carte/Cta.tsx` (contenu déplacé de `S8Cta.tsx`)
- Modify : `src/PromoVideo.tsx`, `src/Root.tsx`, `src/cartons/LigneEditoriale.tsx`, `scripts/mixage.mjs`
- Delete : `src/scenes/S1Aube.tsx` … `S9Payoff.tsx`, `src/scenes/N2Crepuscule.tsx`, `src/scenes/index.tsx`, `src/cartons/InterTitre.tsx`, `src/nature/`, `src/personnage/`, `src/ui/Panneaux.tsx`, `src/ui/PhoneGuidage.tsx`, `src/camera/`
- Keep : `src/physique.tsx`, `src/ui/Contours.tsx`, `src/ui/icones.tsx`, `src/cartons/SousTitres.tsx`, `src/vo.ts`, `src/vo-script.ts`, `src/theme.ts`, `src/format.ts`, `src/fontes.ts`

**Interfaces (produites, consommées par toutes les tâches suivantes) :**

```ts
// durees.ts
export interface Chapitre extends ChapitreDef { duree: number; debut: number }
export const CHAPITRES: readonly Chapitre[];      // montage 41 s
export const CHAPITRES_15: readonly Chapitre[];   // cut 15 s
export function reperes(chapitres: readonly Chapitre[]): Reperes;
// scenes/FilmCarte.tsx
export const FilmCarte: React.FC<{ format: Format; chapitres: readonly Chapitre[] }>;
```

- [ ] **Step 1 : réécrire les défs de `src/durees.ts`**

Remplacer `DEFS`/`DEFS_15` (supprimer les champs `vo`/`voDecalage`/`voDeborde`/`elastique` — plus aucun chapitre n'a de VO ; la machinerie `FENETRES_VO` reste et devient vide) :

```ts
// Montage 1 230 frames = 41,0 s : trois actes, un seul vol de caméra.
const DEFS: readonly ChapitreDef[] = [
  { id: "ouverture", base: 90, mode: "aube" },    // papier, courbes, accroche
  { id: "trace", base: 120, mode: "clair" },      // le sentier se dessine
  { id: "guidage", base: 100, mode: "clair" },    // le puck s'élance
  { id: "horsligne", base: 110, mode: "clair" },  // badge hors ligne
  { id: "orage", base: 210, mode: "encre" },      // cellules AROME
  { id: "riposte", base: 190, mode: "crepuscule" }, // variante + bivouac
  { id: "nuit", base: 100, mode: "crepuscule" },  // apaisement
  { id: "france", base: 160, mode: "encre" },     // dézoom + 4 000
  { id: "cta", base: 150, mode: "encre" },
];
// Cut 15 s = 450 frames pile : promesse → orage → riposte → preuve → CTA.
const DEFS_15: readonly ChapitreDef[] = [
  { id: "ouverture", base: 40, mode: "aube" },
  { id: "trace", base: 70, mode: "clair" },
  { id: "orage", base: 100, mode: "encre" },
  { id: "riposte", base: 70, mode: "crepuscule" },
  { id: "france", base: 70, mode: "encre" },
  { id: "cta", base: 100, mode: "encre" },
];
```

- [ ] **Step 2 : remplacer `beatsAube` par `reperes()` dans `src/durees.ts`**

```ts
export interface Reperes {
  accrocheMots: readonly number[];
  toponyme: number;
  traceDebut: number;
  traceFin: number;
  pilules: number;
  profil: number;
  puckDepart: number;
  coupure: number | null;
  orageEntree: number;
  tonnerre: number;
  chipMeteo: number;
  pointilles: number;
  varianteDebut: number;
  pluie: number;
  tente: number;
  ficheBivouac: number;
  apaisement: number;
  dezoomDebut: number;
  vagues: readonly number[];
  quatreMille: number;
  ctaBadge: number;
  ctaAction: number;
  total: number;
}

/**
 * Repères temporels ABSOLUS du film, dérivés des chapitres — unique source
 * de synchro entre FilmCarte et scripts/mixage.mjs, pour les deux montages.
 */
export function reperes(chapitres: readonly Chapitre[]): Reperes {
  const c = (id: string) => chapitres.find((x) => x.id === id) ?? null;
  const ouverture = c("ouverture")!;
  const trace = c("trace")!;
  const guidage = c("guidage");
  const horsligne = c("horsligne");
  const orage = c("orage")!;
  const riposte = c("riposte")!;
  const nuit = c("nuit");
  const france = c("france")!;
  const cta = c("cta")!;
  return {
    accrocheMots: [8, 15, 22].map((f) => ouverture.debut + f),
    toponyme: ouverture.debut + Math.round(ouverture.duree * 0.35),
    traceDebut: trace.debut + 4,
    traceFin: trace.debut + trace.duree - 24,
    pilules: trace.debut + Math.round(trace.duree * 0.3),
    profil: trace.debut + Math.round(trace.duree * 0.55),
    puckDepart: guidage ? guidage.debut + 8 : trace.debut + trace.duree - 16,
    coupure: horsligne ? horsligne.debut + 22 : null,
    orageEntree: orage.debut + 8,
    tonnerre: orage.debut + 34,
    chipMeteo: orage.debut + Math.round(orage.duree * 0.42),
    pointilles: orage.debut + Math.round(orage.duree * 0.6),
    varianteDebut: riposte.debut + 10,
    pluie: riposte.debut + Math.round(riposte.duree * 0.25),
    tente: riposte.debut + Math.round(riposte.duree * 0.55),
    ficheBivouac: riposte.debut + Math.round(riposte.duree * 0.62),
    apaisement: nuit ? nuit.debut : riposte.debut + riposte.duree - 10,
    dezoomDebut: nuit ? nuit.debut + Math.round(nuit.duree * 0.6) : france.debut - 10,
    vagues: [0.14, 0.26, 0.36, 0.46, 0.54, 0.62].map(
      (t) => france.debut + Math.round(france.duree * t),
    ),
    quatreMille: france.debut + Math.round(france.duree * 0.5),
    ctaBadge: cta.debut + 14,
    ctaAction: cta.debut + 44,
    total: chapitres.reduce((s, x) => s + x.duree, 0),
  };
}
```

- [ ] **Step 3 : purger l'ancien monde et déplacer le CTA**

```bash
cd tooling/promo-video
git mv src/scenes/S8Cta.tsx src/carte/Cta.tsx
git rm src/scenes/S1Aube.tsx src/scenes/S3Guidage.tsx src/scenes/S4HorsLigne.tsx \
  src/scenes/S5Meteo.tsx src/scenes/S6Bivouac.tsx src/scenes/S7Bonus.tsx \
  src/scenes/S9Payoff.tsx src/scenes/N2Crepuscule.tsx src/scenes/index.tsx \
  src/cartons/InterTitre.tsx src/ui/Panneaux.tsx src/ui/PhoneGuidage.tsx
git rm -r src/nature src/personnage src/camera
```

`src/scenes/types.ts` : garder mais simplifier si besoin (le type `Scene` ne sert plus qu'à `FilmCarte` s'il le réutilise — sinon le supprimer aussi). `src/carte/Cta.tsx` : commenter TOUT le corps du composant déplacé (`/* V10 — recyclé en Task 11 */`) et exporter un stub `export const Cta: React.FC<{ format: Format }> = () => null;` pour que le build reste vert en conservant la copie (badge, action, mentions, attributions) à recycler.

- [ ] **Step 4 : stub `src/scenes/FilmCarte.tsx`**

```tsx
import { AbsoluteFill } from "remotion";
import type { Chapitre } from "../durees";
import type { Format } from "../format";

/** V11 « La carte qui voit » — monté progressivement (plan 2026-08-11). */
export const FilmCarte: React.FC<{
  format: Format;
  chapitres: readonly Chapitre[];
}> = () => <AbsoluteFill style={{ backgroundColor: "#faf6ea" }} />;
```

- [ ] **Step 5 : recâbler `PromoVideo.tsx` et `Root.tsx`**

`PromoVideo` ne mappe plus de scènes :

```tsx
export const PromoVideo: React.FC<{
  format: Format;
  chapitres?: readonly Chapitre[];
  audioSrc?: string;
}> = ({ format, chapitres = CHAPITRES, audioSrc = "audio/mix.m4a" }) => (
  <AbsoluteFill style={{ backgroundColor: SOMBRE.paper }}>
    <FilmCarte format={format} chapitres={chapitres} />
    {VO_ACTIVE ? <SousTitres /> : <LignesEditoriales chapitres={chapitres} />}
    {MIX_DISPONIBLE ? <Audio src={staticFile(audioSrc)} /> : null}
  </AbsoluteFill>
);
```

`Root.tsx` : supprimer la composition `Personnage` (et l'import `EssaiPersonnage`) ; les trois compositions `Promo-9x16` / `Promo-16x9` / `Promo-15s-9x16` restent inchangées.

- [ ] **Step 6 : recaler `src/cartons/LigneEditoriale.tsx`**

Remplacer `LIGNES` (fenêtres locales aux nouveaux chapitres ; les lignes bonus disparaissent — périmètre spec) :

```ts
const LIGNES: Ligne[] = [
  { chapitreId: "guidage", texte: "Une flèche qui suit le sentier, jamais le vol d'oiseau.",
    kicker: "Guidage GPS", kickerIcone: "navigation", debut: 16, fin: 92, sombre: false },
  { chapitreId: "horsligne", texte: "Le réseau s'arrête. Pas votre randonnée.",
    kicker: "Hors ligne", kickerIcone: "satellite", debut: 30, fin: 102, sombre: false },
  { chapitreId: "orage", texte: "La météo du sentier, pas celle de la vallée.",
    kicker: "Météo d'altitude", kickerIcone: "soleil", debut: 92, fin: 200, sombre: false },
  { chapitreId: "riposte", texte: "Des emplacements suggérés, pas devinés.",
    kicker: "Bivouac", kickerIcone: "tente", debut: 60, fin: 180, sombre: false },
];
```

(Le clamp `fin = Math.min(ligne.fin, chap.duree - 10)` existant gère le cut 15 s, où seul `orage`/`riposte` matchent avec des fenêtres raccourcies.)

- [ ] **Step 7 : recaler `scripts/mixage.mjs` sur `reperes()`**

Remplacer l'import `beatsAube` par `reperes`. Dans `genereSfxHook()` (renommer `genereSfxSynthese()`), garder riser/boom/thump et AJOUTER tonnerre + pluie :

```js
// tonnerre : grondement long — sinus glissant très grave + bruit, queue 3,2 s.
execFileSync("ffmpeg", ["-y", "-f", "lavfi", "-i",
  "aevalsrc='0.7*sin(2*PI*(30+45*exp(-5*t))*t)*exp(-1.1*t)+0.55*(2*random(0)-1)*exp(-3.5*t)':s=48000:d=3.2",
  "-af", "lowpass=f=280,alimiter=limit=0.9",
  path.join(SFX_DIR, "tonnerre.wav")], { stdio: "ignore" });
// pluie : nappe de bruit rose filtré (seed fixe : déterministe).
execFileSync("ffmpeg", ["-y", "-f", "lavfi", "-i",
  "anoisesrc=color=pink:sample_rate=48000:duration=6:seed=42",
  "-af", "highpass=f=900,lowpass=f=6000,volume=0.5",
  path.join(SFX_DIR, "pluie.wav")], { stdio: "ignore" });
```

Remplacer TOUT le bloc d'événements SFX par (les gardes `if` couvrent le cut 15 s) :

```js
const r = reperes(chapitres);
const sfx = [];
// Acte 1 — l'air de la carte, le tracé, le départ.
sfx.push({ fichier: "vent.mp3", debutF: 0, dureeS: 2.4, vol: 0.2, fondu: 0.6 });
r.accrocheMots.forEach((m, i) =>
  sfx.push({ fichier: "thump.wav", debutF: m, dureeS: 0.45, vol: [0.5, 0.42, 0.55][i], fondu: 0.01 }));
sfx.push({ fichier: "thump.wav", debutF: r.traceDebut, dureeS: 0.45, vol: 0.4, fondu: 0.01 });
sfx.push({ fichier: "clic.mp3", debutF: r.pilules, dureeS: 0.35, vol: 0.32 });
sfx.push({ fichier: "clic.mp3", debutF: r.profil, dureeS: 0.35, vol: 0.28 });
sfx.push({ fichier: "oiseaux.mp3", debutF: r.puckDepart, dureeS: 2.8, vol: 0.3, fondu: 0.4 });
// Acte 2 — coupure, orage, riposte.
if (r.coupure !== null)
  sfx.push({ fichier: "clic.mp3", debutF: r.coupure, dureeS: 0.35, vol: 0.45 });
sfx.push({ fichier: "riser.wav", debutF: Math.max(0, r.tonnerre - 31), dureeS: 1.05, vol: 0.45, fondu: 0.08 });
sfx.push({ fichier: "tonnerre.wav", debutF: r.tonnerre, dureeS: 3.2, vol: 0.55, fondu: 0.01 });
sfx.push({ fichier: "ping.mp3", debutF: r.chipMeteo, dureeS: 0.7, vol: 0.38 });
sfx.push({ fichier: "pluie.wav", debutF: r.pluie, dureeS: 4.5, vol: 0.25, fondu: 0.8 });
sfx.push({ fichier: "thump.wav", debutF: r.tente, dureeS: 0.45, vol: 0.45, fondu: 0.01 });
sfx.push({ fichier: "clic.mp3", debutF: r.ficheBivouac, dureeS: 0.35, vol: 0.3 });
sfx.push({ fichier: "grillons.mp3", debutF: r.tente + 20, dureeS: 3.6, vol: 0.28, fondu: 0.8 });
// Acte 3 — dézoom, preuve, CTA.
sfx.push({ fichier: "whoosh.mp3", debutF: Math.max(0, r.dezoomDebut - 2), dureeS: 1.1, vol: 0.3, fondu: 0.25 });
sfx.push({ fichier: "boom.wav", debutF: r.quatreMille, dureeS: 1.6, vol: 0.4, fondu: 0.01 });
sfx.push({ fichier: "thump.wav", debutF: r.ctaBadge, dureeS: 0.45, vol: 0.5, fondu: 0.01 });
```

Entrée musique retenue (branche sans VO) : `st = ((r.traceDebut - 6) / FPS).toFixed(2)`, `d=0.8` — l'air de nuit + les courbes qui se dessinent précèdent la musique.

- [ ] **Step 8 : vérifier build vert + mixes**

Run : `npx tsc --noEmit && node --experimental-strip-types scripts/mixage.mjs`
Attendu : 0 erreur TS ; `mix.m4a` (41,0 s) et `mix-15.m4a` (15,0 s) écrits.

- [ ] **Step 9 : commit**

```bash
git add -A && git commit -m "feat(promo-video): V11 — squelette carte vivante (chapitres, repères, purge V10)

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 3 : `chemin.ts` — géométrie de sentier (TDD)

**Files :**
- Create : `src/carte/chemin.ts`, `src/carte/chemin.test.ts`
- Modify : `package.json` (script `"test:carte": "node --experimental-strip-types --test src/carte/*.test.ts"`)

**Interfaces (produites) :**

```ts
export type Pt = readonly [number, number];
export function longueurCumulee(points: readonly Pt[]): number[];
export function pointSurChemin(points: readonly Pt[], t: number): { x: number; y: number; angle: number };
export function versPathD(points: readonly Pt[]): string; // Catmull-Rom → cubiques
```

- [ ] **Step 1 : écrire les tests (échec attendu)**

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { longueurCumulee, pointSurChemin, versPathD } from "./chemin.ts";

const CARRE: readonly (readonly [number, number])[] = [[0, 0], [100, 0], [100, 100]];

test("longueurCumulee est croissante et part de 0", () => {
  assert.deepEqual(longueurCumulee(CARRE), [0, 100, 200]);
});
test("pointSurChemin borne t et interpole", () => {
  assert.deepEqual(pointSurChemin(CARRE, 0), { x: 0, y: 0, angle: 0 });
  const m = pointSurChemin(CARRE, 0.25);
  assert.equal(Math.round(m.x), 50);
  assert.equal(Math.round(m.y), 0);
  const fin = pointSurChemin(CARRE, 1.4);
  assert.equal(Math.round(fin.x), 100);
  assert.equal(Math.round(fin.y), 100);
  assert.equal(Math.round(pointSurChemin(CARRE, 0.75).angle), 90);
});
test("versPathD commence par M et contient une cubique", () => {
  const d = versPathD(CARRE);
  assert.match(d, /^M 0 0/);
  assert.match(d, / C /);
});
```

Run : `npm run test:carte` — attendu : FAIL (module absent).

- [ ] **Step 2 : implémenter `chemin.ts`**

```ts
/** Géométrie pure de polyligne — AUCUN import remotion/React (testé par Node). */
export type Pt = readonly [number, number];

export function longueurCumulee(points: readonly Pt[]): number[] {
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    const [xa, ya] = points[i - 1]!;
    const [xb, yb] = points[i]!;
    cum.push(cum[i - 1]! + Math.hypot(xb - xa, yb - ya));
  }
  return cum;
}

/** Position + cap (degrés) à l'abscisse curviligne normalisée t ∈ [0,1] (clampé). */
export function pointSurChemin(points: readonly Pt[], t: number) {
  const cum = longueurCumulee(points);
  const total = cum[cum.length - 1]!;
  const cible = Math.max(0, Math.min(1, t)) * total;
  let i = 1;
  while (i < cum.length - 1 && cum[i]! < cible) i++;
  const [xa, ya] = points[i - 1]!;
  const [xb, yb] = points[i]!;
  const seg = cum[i]! - cum[i - 1]! || 1;
  const u = (cible - cum[i - 1]!) / seg;
  return {
    x: xa + (xb - xa) * u,
    y: ya + (yb - ya) * u,
    angle: (Math.atan2(yb - ya, xb - xa) * 180) / Math.PI,
  };
}

/** Path SVG lissé (Catmull-Rom → Bézier cubiques, tension 1/6). */
export function versPathD(points: readonly Pt[]): string {
  if (points.length < 2) return "";
  const p = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))]!;
  let d = `M ${p(0)[0]} ${p(0)[1]}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = p(i - 1); const [x1, y1] = p(i);
    const [x2, y2] = p(i + 1); const [x3, y3] = p(i + 2);
    d += ` C ${(x1 + (x2 - x0) / 6).toFixed(1)} ${(y1 + (y2 - y0) / 6).toFixed(1)}, ${(
      x2 - (x3 - x1) / 6).toFixed(1)} ${(y2 - (y3 - y1) / 6).toFixed(1)}, ${x2} ${y2}`;
  }
  return d;
}
```

- [ ] **Step 3 : tests verts** — Run : `npm run test:carte` → PASS (3 tests).
- [ ] **Step 4 : commit** — `git add -A && git commit -m "feat(promo-video): géométrie de sentier (chemin.ts, testée)" ...`

---

### Task 4 : `CameraVue` + projection écran (TDD sur la partie pure)

**Files :**
- Create : `src/carte/projection.ts`, `src/carte/projection.test.ts`, `src/carte/CameraVue.tsx`

**Interfaces (produites) :**

```ts
// projection.ts (pur)
export interface VueCamera { x: number; y: number; zoom: number }
export interface EtapeVue extends VueCamera { frame: number }
export function vueCamera(etapes: readonly EtapeVue[], frame: number,
  easing: (t: number) => number): VueCamera;      // interpolation par segment, zoom en LOG
export function projette(vue: VueCamera, largeurEcran: number, hauteurEcran: number,
  wx: number, wy: number): { x: number; y: number }; // monde → écran
// CameraVue.tsx
export const CameraVue: React.FC<{ vue: VueCamera; children: React.ReactNode }>;
```

- [ ] **Step 1 : tests (échec attendu)**

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { projette, vueCamera } from "./projection.ts";

const lineaire = (t: number) => t;
const ETAPES = [
  { frame: 0, x: 0, y: 0, zoom: 1 },
  { frame: 10, x: 100, y: 50, zoom: 4 },
] as const;

test("vueCamera clampe et interpole le zoom en log", () => {
  assert.deepEqual(vueCamera(ETAPES, -5, lineaire), { x: 0, y: 0, zoom: 1 });
  const mi = vueCamera(ETAPES, 5, lineaire);
  assert.equal(mi.x, 50);
  assert.equal(Math.round(mi.zoom * 100) / 100, 2); // exp(log4 / 2)
  assert.deepEqual(vueCamera(ETAPES, 99, lineaire), { x: 100, y: 50, zoom: 4 });
});
test("projette : le point visé tombe au centre écran", () => {
  const vue = { x: 2048, y: 2048, zoom: 0.5 };
  assert.deepEqual(projette(vue, 1080, 1920, 2048, 2048), { x: 540, y: 960 });
  assert.deepEqual(projette(vue, 1080, 1920, 2148, 2048), { x: 590, y: 960 });
});
```

- [ ] **Step 2 : implémenter `projection.ts`** — même maths que l'ancienne `Camera` (interpolation par segment avec easing PAR SEGMENT, zoom `exp(lerp(log))`, clamp aux bornes) ; `projette` : `{ x: largeurEcran / 2 + (wx - vue.x) * vue.zoom, y: hauteurEcran / 2 + (wy - vue.y) * vue.zoom }`.

- [ ] **Step 3 : `CameraVue.tsx`** — reprend le rendu de l'ancienne `Camera` mais sur une vue déjà calculée :

```tsx
import { useVideoConfig } from "remotion";
import type { VueCamera } from "./projection";

/** Travelling sur monde géant — la vue est calculée par FilmCarte (vol continu). */
export const CameraVue: React.FC<{ vue: VueCamera; children: React.ReactNode }> = ({
  vue, children }) => {
  const { width, height } = useVideoConfig();
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
      <div style={{ position: "absolute", transformOrigin: "0 0",
        transform: `translate(${width / 2 - vue.x * vue.zoom}px, ${
          height / 2 - vue.y * vue.zoom}px) scale(${vue.zoom})` }}>
        {children}
      </div>
    </div>
  );
};
```

- [ ] **Step 4 : tests + tsc verts** — `npm run test:carte && npx tsc --noEmit`.
- [ ] **Step 5 : commit.**

---

### Task 5 : `monde.ts` (données géo) + `FondTopo`

**Files :**
- Create : `src/carte/monde.ts`, `src/carte/FondTopo.tsx`

**Interfaces (produites) :**

```ts
// monde.ts (pur, données)
export const CARTE_L = 4096; export const CARTE_H = 4096;
export const CARTO = { papier, courbe, courbeMaitresse, foret, glacier, eau, encre, blaze, or };
export const SENTIER: readonly Pt[];   // boucle Chamonix (départ = retour)
export const VARIANTE: readonly Pt[];  // bifurcation vers le replat abrité
export const BIVOUAC: Pt;              // [1900, 1180]
export const MASSIF_CENTRES: readonly { x; y; anneaux; pas; graine }[];
export const TOPONYMES: readonly { nom: string; x; y; taille: "ville" | "lieu" }[];
export const FORETS: readonly (readonly Pt[])[];
export const GLACIER: readonly Pt[];
export const ARVE: readonly Pt[];      // rivière
// FondTopo.tsx
export const FondTopo: React.FC<{ heure: number; orage: number; avancement: number; frame: number }>;
```

- [ ] **Step 1 : écrire `monde.ts` avec ces données exactes**

```ts
export const SENTIER: readonly Pt[] = [
  [1250, 1700], [1330, 1620], [1300, 1500], [1380, 1440], [1310, 1380],
  [1400, 1320], [1330, 1260], [1450, 1180], [1600, 1140], [1750, 1100],
  [1900, 980], [2100, 940], [2150, 1150], [1900, 1180], [1950, 1350],
  [1850, 1500], [1700, 1600], [1500, 1680], [1250, 1700],
];
// La variante quitte la crête au lac (index 9) et rejoint le replat à l'abri.
export const VARIANTE: readonly Pt[] = [[1750, 1100], [1820, 1160], [1900, 1180]];
export const BIVOUAC: Pt = [1900, 1180];
export const MASSIF_CENTRES = [
  { x: 2600, y: 1100, anneaux: 9, pas: 130, graine: 1.7 },
  { x: 1500, y: 900, anneaux: 7, pas: 110, graine: 4.2 },
  { x: 900, y: 2600, anneaux: 6, pas: 120, graine: 7.9 },
  { x: 3100, y: 2900, anneaux: 8, pas: 125, graine: 11.3 },
] as const;
export const TOPONYMES = [
  { nom: "Chamonix-Mont-Blanc", x: 1150, y: 1820, taille: "ville" },
  { nom: "La Flégère", x: 1430, y: 1150, taille: "lieu" },
  { nom: "Lac Blanc", x: 1780, y: 1050, taille: "lieu" },
  { nom: "Aiguille Verte", x: 2620, y: 950, taille: "lieu" },
  { nom: "Mer de Glace", x: 2750, y: 1950, taille: "lieu" },
] as const;
```

`FORETS` : trois polygones (8-10 points chacun) sur le fond de vallée ouest (autour de [900, 1900], [1450, 2200], [700, 1300]) ; `GLACIER` : polygone allongé NE→SO autour de [2700, 1700]→[2450, 2300] ; `ARVE` : polyligne [400, 2450]→[1250, 1750]→[2100, 1900]→[3300, 2700] douce. Auteur libre sur les coordonnées exactes de ces trois-là (contrôle visuel au still), le reste est fixé ci-dessus.

- [ ] **Step 2 : implémenter `FondTopo`**

Contenu (un seul `<svg>` de 4096×4096 + calques div) :
1. fond papier `CARTO.papier` ;
2. courbes de niveau : `anneaux()` (fonction locale, harmoniques sinusoïdales seedées — code ci-dessous), une maîtresse toutes les 5 ; dessin progressif : `strokeDasharray` avec `pathLength={1}` et `strokeDashoffset={1 - avancementAnneau}` où `avancementAnneau = clamp((avancement * nTotal - index) , 0, 1)` (cascade centre → extérieur) ;
3. relief : par massif, deux gradients radiaux superposés (versant lumière `rgba(255,255,255,0.28)` décalé NO, versant ombre `rgba(30,42,32,0.16)` décalé SE) ;
4. forêts/glacier/lac/rivière en aplats `CARTO` ;
5. toponymes en Archivo italique (`ville` 44 px encre, `lieu` 30 px sépia), rose des vents 90 px et échelle « 0 ─ 1 km » en bas de monde ;
6. teinte du jour PAR-DESSUS (div plein monde) : `backgroundColor` via `interpolateColors(heure, [0, 0.3, 0.55, 0.8, 1], ["rgba(38,52,84,0.34)", "rgba(255,246,224,0)", "rgba(255,214,150,0.12)", "rgba(236,150,80,0.2)", "rgba(10,16,20,0.55)"])` puis voile orage : `backgroundColor: rgba(52,60,70,${0.38 * orage})`.

```ts
function anneaux(cx: number, cy: number, n: number, pas: number, graine: number): string[] {
  const paths: string[] = [];
  for (let i = 1; i <= n; i++) {
    const pts: string[] = [];
    for (let a = 0; a <= 64; a++) {
      const t = (a / 64) * Math.PI * 2;
      const d = i * pas * (1 + 0.16 * Math.sin(3 * t + graine + i * 0.7)
        + 0.09 * Math.sin(7 * t + graine * 2.3 + i));
      pts.push(`${(cx + Math.cos(t) * d).toFixed(1)} ${(cy + Math.sin(t) * d).toFixed(1)}`);
    }
    paths.push(`M ${pts.join(" L ")} Z`);
  }
  return paths;
}
```

- [ ] **Step 3 : brancher provisoirement dans `FilmCarte`** — vue fixe `{ x: 1700, y: 1500, zoom: 0.42 }`, `heure=0.35`, `orage=0`, `avancement = frame / 60`.
- [ ] **Step 4 : vérifier au still** — Run : `npx tsc --noEmit && npx remotion still Promo-9x16 out/v11-fond.png --frame=70` puis LIRE l'image : courbes lisibles, relief doux, toponymes placés, aucune couleur criarde.
- [ ] **Step 5 : commit.**

---

### Task 6 : `Sentier` + `Puck`

**Files :**
- Create : `src/carte/Sentier.tsx`, `src/carte/Puck.tsx`

**Interfaces (produites) :**

```ts
export const Sentier: React.FC<{ avancement: number; pointille: number; variante: number }>;
// avancement/variante ∈ [0,1] : déroulé du tracé ; pointille ∈ [0,1] : portion
// FINALE du tracé principal re-rendue en tirets (menacée par l'orage).
export const Puck: React.FC<{ x: number; y: number; angle: number; halo: number }>;
```

- [ ] **Step 1 : `Sentier.tsx`** — un `<svg>` plein monde : path `versPathD(SENTIER)` stroke `CARTO.blaze` largeur 11, `strokeLinecap="round"`, `pathLength={1}`, `strokeDasharray: 1`, `strokeDashoffset: 1 - avancement` ; halo sous-jacent même path stroke `rgba(192,51,27,0.18)` largeur 26. Pointillés : second path identique par-dessus, `strokeDasharray: "0.012 0.014"` (unités pathLength), `stroke: "#8a2a16"`, opacité `pointille`, limité à la portion crête via `strokeDashoffset`/masque : re-tracer seulement `SENTIER.slice(9, 14)` (lac → arête → sommet → descente) dans un path séparé — plus simple et suffisant. Variante : path `versPathD(VARIANTE)` même style blaze, tirets fins `"0.03 0.02"` puis plein quand `variante ≥ 1`, déroulé par `strokeDashoffset: 1 - variante`.
- [ ] **Step 2 : `Puck.tsx`** — div absolue à `left: x, top: y`, `translate(-50%, -50%) rotate(angle + 90deg)` : cercle blanc 52 px, liseré blaze 5 px, chevron directionnel encre (SVG 24 px), halo pulsant `rgba(192,51,27,0.25)` de rayon `40 + halo * 26` px (halo ∈ [0,1] fourni par FilmCarte : `0.5 + 0.5 * sin(frame / 9)`).
- [ ] **Step 3 : brancher dans `FilmCarte`** (provisoire) : `avancement = interpolate(frame, [30, 140], [0, 1])`, puck à `pointSurChemin(SENTIER, interpolate(frame, [150, 400], [0, 0.5]))`.
- [ ] **Step 4 : stills** — frames 100 (tracé mi-dessiné) et 250 (puck en montée) : le blaze tranche sur le papier, le puck est lisible à zoom 0.42.
- [ ] **Step 5 : commit.**

---

### Task 7 : FilmCarte — acte 1 complet (ouverture, tracé, guidage)

**Files :**
- Modify : `src/scenes/FilmCarte.tsx` (remplace les branchements provisoires)
- Create : `src/carte/Overlays.tsx`, `src/carte/Profil.tsx`

**Interfaces :**
- Consomme : `reperes`, `vueCamera`/`projette`/`CameraVue`, `pointSurChemin`, `FondTopo`, `Sentier`, `Puck`, `physique.tsx` (`claque`, `poser`, `secousse`, `Onde`), `fontes`, `icones`.
- Produit : `Overlays: React.FC<{ vue: VueCamera; format: Format; r: Reperes; chapitres }>` (pilules stats, badge hors-ligne, chip météo, fiche bivouac — ancrés par `projette`, taille ÉCRAN fixe) ; `Profil: React.FC<{ montee: number }>` (profil altimétrique 2,5D qui se soulève le long du tracé).

- [ ] **Step 1 : structurer `FilmCarte`** — calculs en tête :

```tsx
const r = useMemo(() => reperes(chapitres), [chapitres]);
const frame = useCurrentFrame();
// Vol continu : étapes serrées, easing Easing.bezier(0.33, 0, 0.18, 1).
const zBase = format === "9x16" ? 0.42 : 0.34;
const suiviTrace = pointSurChemin(SENTIER, deroule(frame, r.traceDebut, r.traceFin));
const tPuck = interpolate(frame, [r.puckDepart, r.varianteDebut], [0, 0.52], CLAMP);
const etapes: EtapeVue[] = [
  { frame: 0, x: 1700, y: 1500, zoom: zBase },
  { frame: r.traceDebut, x: 1300, y: 1650, zoom: zBase * 1.7 },
  // pendant le tracé la caméra SUIT la tête du tracé (voir step 2)
  { frame: r.puckDepart, x: 1350, y: 1450, zoom: zBase * 2.1 },
  { frame: r.orageEntree, x: 2000, y: 1200, zoom: zBase * 1.05 },  // élévation massif
  { frame: r.varianteDebut, x: 1850, y: 1160, zoom: zBase * 1.9 }, // replat
  { frame: r.apaisement, x: BIVOUAC[0], y: BIVOUAC[1], zoom: zBase * 2.2 },
  { frame: r.dezoomDebut, x: BIVOUAC[0], y: BIVOUAC[1], zoom: zBase * 2.2 },
];
const vueBase = vueCamera(etapes, frame, Easing.bezier(0.33, 0, 0.18, 1));
// Suivi de tête de tracé : mélange la vue vers la tête pendant [traceDebut, traceFin].
const suivi = interpolate(frame, [r.traceDebut + 10, r.traceFin], [0, 1], CLAMP)
  * interpolate(frame, [r.traceFin, r.puckDepart], [1, 0], CLAMP);
const vue = { ...vueBase, x: lerp(vueBase.x, suiviTrace.x, suivi * 0.8),
  y: lerp(vueBase.y, suiviTrace.y, suivi * 0.8) };
```

`heure` et `orage` par repères : `heure = interpolate(frame, [0, r.traceDebut, r.orageEntree, r.pluie, r.tente, r.apaisement, r.total], [0.22, 0.35, 0.52, 0.6, 0.75, 0.85, 0.95], CLAMP)` ; `orage = interpolate(frame, [r.orageEntree, r.tonnerre, r.pluie + 40, r.apaisement], [0, 0.85, 1, 0.15], CLAMP)`.

- [ ] **Step 2 : couches de l'acte 1** — dans `<CameraVue vue={vue}>` : `FondTopo(heure, orage, avancement: deroule(frame, 8, r.traceDebut + 20), frame)`, `Sentier(avancement: deroule(frame, r.traceDebut, r.traceFin), pointille: 0 pour l'instant, variante: 0)`, `Puck` visible dès `r.puckDepart` à `pointSurChemin(SENTIER, tPuck)`. HORS caméra : accroche « La montagne appelle. » (mots ressorts aux `r.accrocheMots`, Fraunces 900, `width * 0.14` en 9:16, encre sur papier, se dissout à `r.traceDebut + 20`), wordmark « En Plein Air » (haut de cadre, comme V10, s'efface à `r.pilules`), toponyme principal déjà dans le fond. Secousses : `secousses(frame, [...r.accrocheMots.map(m => m + 2)], 0.5)` appliquées en translateY du monde.
- [ ] **Step 3 : `Overlays.tsx` — pilules stats** — composant ancré : `const p = projette(vue, width, height, 1250, 1700)` (départ du sentier) ; pilule Archivo 700 sur fond `rgba(255,253,246,0.92)`, liseré encre, contenu « 12,4 km · 890 m D+ · T3 » (icônes `sentier`/`denivele` du registre si disponibles, sinon texte seul), entrée `poser(claque(frame, fps, r.pilules))`, disparition à `r.orageEntree`.
- [ ] **Step 4 : `Profil.tsx`** — mini-panneau 2,5D bas de cadre (PAS ancré carte : bandeau écran, safe zone bottom 0,155) : sparkline du profil (path fixe stylisé de la boucle : montée forte, replat, descente), se dessine par `deroule(montee)`, drapeaux d'étapes aux 1/3 ; visible de `r.profil` à `r.puckDepart + 30`.
- [ ] **Step 5 : stills** — frames `r.accrocheMots[2] + 4` (accroche posée), `r.pilules + 8`, `r.profil + 20`, `r.puckDepart + 40` (9:16 ET 16:9 pour le cadrage). Vérifier : safe zones, lisibilité pilule, la ligne éditoriale guidage ne chevauche pas le profil.
- [ ] **Step 6 : commit.**

---

### Task 8 : Acte 2a — hors-ligne + orage

**Files :**
- Create : `src/carte/Meteo.tsx`
- Modify : `src/scenes/FilmCarte.tsx`, `src/carte/Overlays.tsx`

**Interfaces :** `Meteo: React.FC<{ entree: number; sortie: number; frame: number }>` — 3 cellules AROME.

- [ ] **Step 1 : badge hors-ligne (Overlays)** — à `r.coupure` (garde `null` pour le cut) : pilule sombre `rgba(13,18,15,0.85)` texte crème « Hors ligne » + icône `satellite`, ancrée au puck (`projette` de sa position + décalage écran [0, -90]), entrée `poser(claque(...))` + `Onde` encre ; trois barres réseau qui s'éteignent en cascade (`4 + i * 5` frames après `r.coupure`). La carte, elle, ne change PAS (c'est le message).
- [ ] **Step 2 : `Meteo.tsx`** — cellules : `<g>` par cellule, ellipse `rx≈420, ry≈300` remplie d'un gradient radial `rgba(70,80,92,0.55) → rgba(70,80,92,0)` + hachures diagonales (pattern SVG `patternTransform="rotate(35)"`, traits `rgba(40,48,58,0.5)` translatés par `frame`) ; positions cibles [1750, 850], [2250, 1000], [1500, 1100] ; entrée depuis l'ouest : `x = cible.x - (1 - entree) * 1400`, easing dans FilmCarte ; lueurs internes : 2 ellipses crème `opacity: max(0, sin((frame - g) / 3)) * 0.5` clampées à des fenêtres de 6 frames démarrant à `r.tonnerre + 2` et `r.tonnerre + 40` (jamais d'éclair au sol). Sortie est : `x += sortie * 1600`.
- [ ] **Step 3 : brancher dans FilmCarte** — `entree = deroule(frame, r.orageEntree, r.chipMeteo)`, `sortie = deroule(frame, r.apaisement, r.apaisement + 70)` ; secousse `secousse(frame, r.tonnerre, 1.1)` sur le monde ; `Sentier.pointille = deroule(frame, r.pointilles, r.pointilles + 24)`.
- [ ] **Step 4 : chip météo (Overlays)** — ancrée sommet [2100, 940] : pilule sombre « Orage 16 h · AROME » + icône `soleil` barrée ou `pluie` du registre, entrée TAMPON à `r.chipMeteo`, `Onde` blaze discrète.
- [ ] **Step 5 : stills** — `r.coupure + 12`, `r.tonnerre + 6` (lueur visible, monde secoué), `r.pointilles + 30` (tirets lisibles sous la nappe). Contrôler le contraste de la ligne éditoriale météo sur carte plombée — si faible, passer `sombre: true` dans `LIGNES`.
- [ ] **Step 6 : commit.**

---

### Task 9 : Acte 2b — la riposte (variante, bivouac, pluie, soir)

**Files :**
- Create : `src/carte/ZoneBivouac.tsx`, `src/carte/Pluie.tsx`
- Modify : `src/scenes/FilmCarte.tsx`, `src/carte/Overlays.tsx`

**Interfaces :** `ZoneBivouac: React.FC<{ ombre: number; tente: number }>` ; `Pluie: React.FC<{ intensite: number; frame: number }>`.

- [ ] **Step 1 : variante** — `Sentier.variante = deroule(frame, r.varianteDebut, r.varianteDebut + 30)` (déroulé RAPIDE : la riposte est vive), thump déjà calé au mix.
- [ ] **Step 2 : `ZoneBivouac.tsx`** — polygone autour du replat (`[[1830,1120],[1980,1110],[2030,1200],[1960,1260],[1850,1240]]`), remplissage `rgba(90,140,90,0.28) * ombre`, liseré pointillé vert ; marqueur tente : cercle crème 46 px + icône `tente` encre, ressort TAMPON à `tente`, `Onde` verte.
- [ ] **Step 3 : fiche bivouac (Overlays)** — carte compacte ancrée au marqueur (décalage écran [0, -120]) : titre Archivo 700 « Bivouac autorisé », ligne « dès 19 h · réglementation locale à vérifier » (le caveat), entrée REBOND à `r.ficheBivouac`, sortie à `r.apaisement + 20`.
- [ ] **Step 4 : `Pluie.tsx`** — plein monde, moitié ouest (rect x<1600 + masque doux) : pattern de traits verticaux inclinés 12°, `rgba(90,110,130,0.4)`, translation y `(frame * 34) % 128`, opacité `intensite` ; branché `intensite = deroule(frame, r.pluie, r.pluie + 30) * (1 - deroule(frame, r.apaisement, r.apaisement + 50))`.
- [ ] **Step 5 : puck au bivouac** — `tPuck` : après `r.varianteDebut`, le puck suit `VARIANTE` (`pointSurChemin(VARIANTE, deroule(frame, r.varianteDebut + 6, r.tente))`) puis s'arrête sur `BIVOUAC` ; halo chaud or au soir (`halo` renforcé après `r.tente`).
- [ ] **Step 6 : stills** — `r.varianteDebut + 20`, `r.tente + 8`, `r.ficheBivouac + 16`, `r.apaisement - 10` (pluie à l'ouest, puck au sec, soir doré).
- [ ] **Step 7 : commit.**

---

### Task 10 : Acte 3 — grand dézoom + France aux 4 000 sentiers

**Files :**
- Create : `src/carte/France.tsx`
- Modify : `src/scenes/FilmCarte.tsx`

**Interfaces :** `France: React.FC<{ allumage: number; vagues: readonly number[]; frame: number }>` + `export const CHAMONIX_FRANCE: Pt = [2980, 1620]` (position de la vallée sur la carte France 4096×4096).

- [ ] **Step 1 : `France.tsx`** — contour hexagone stylisé (path ~20 points, encre fine sur papier nuit `#101713`) + Corse ; massifs :

```ts
const MASSIFS = [
  { nom: "Alpes", cx: 3050, cy: 2100, rayon: 520, n: 1400, graine: 3.1 },
  { nom: "Pyrénées", cx: 1750, cy: 3350, rayon: 560, n: 800, graine: 8.7 },
  { nom: "Massif central", cx: 2150, cy: 2350, rayon: 430, n: 700, graine: 5.2 },
  { nom: "Vosges", cx: 3150, cy: 950, rayon: 260, n: 400, graine: 12.9 },
  { nom: "Jura", cx: 3000, cy: 1450, rayon: 260, n: 400, graine: 6.6 },
  { nom: "Corse", cx: 3650, cy: 3500, rayon: 220, n: 300, graine: 9.4 },
] as const; // total 4 000
function hash(i: number, graine: number): number {
  const s = Math.sin(i * 127.1 + graine * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
```

Chaque point : position polaire `(hash(i, g) * rayon, hash(i + 0.5, g) * 2π)` densifiée vers le centre (`r *= hash`), rond blaze 6 px, allumé quand `frame ≥ vagueDuMassif + hash(i, g + 1) * 26`, pop d'échelle 1.8→1 sur 6 frames. Rendre en `<circle>` groupés par massif (4 000 cercles : OK en SSR, mais si un rendu de still dépasse ~10 s, regrouper en 4 `<path>` de points par vague).

- [ ] **Step 2 : le dézoom composite dans FilmCarte** — à partir de `r.dezoomDebut`, basculer l'arbre :

```tsx
const p = deroule(frame, r.dezoomDebut, r.quatreMille + 10);       // progression partagée
const sVallee = Math.exp(interpolate(p, [0, 1], [0, Math.log(0.004)])); // 1 → 0.004
const zoomFr = Math.exp(interpolate(p, [0, 1], [Math.log(vueBivouac.zoom), Math.log(zFrance)]));
// zFrance : 9:16 → 0.42 ; 16:9 → 0.34 (la France remplit le cadre)
// La vallée entière (CameraVue interne fixe sur le bivouac) est rendue dans un
// div de CARTE_L×CARTE_H, scalé sVallee et centré sur CHAMONIX_FRANCE dans le
// monde France ; la caméra France vise interpolate(p, CHAMONIX_FRANCE → centre France).
```

À `p=0`, le produit `zoomFr × sVallee` = zoom vallée du plan précédent : **aucun saut visuel** (les deux rampes sont log-linéaires sur la même progression easée). La vallée fond en un point blaze qui devient LE point Chamonix de la France.

- [ ] **Step 3 : carton preuve** — HORS caméra, à `r.quatreMille` : « 4 000 sentiers, déjà sur le terrain. » Fraunces 900 crème, `width * 0.09` en 9:16 sur deux lignes, entrée LOURD + secousse, `Onde` blaze ; kicker au-dessus « Déjà disponible » Archivo. Disparaît à `cta.debut - 8`.
- [ ] **Step 4 : stills** — `r.dezoomDebut + 20` (vallée qui rétrécit, pas de saut), `r.vagues[2] + 10` (vagues en cours), `r.quatreMille + 20` (carton + France constellée).
- [ ] **Step 5 : commit.**

---

### Task 11 : CTA final

**Files :**
- Modify : `src/carte/Cta.tsx` (dé-commenter et adapter le contenu V10), `src/scenes/FilmCarte.tsx`

- [ ] **Step 1 : adapter `Cta.tsx`** — reprendre du corps V10 commenté : badge « Gratuite sur iOS » + « — bientôt sur Android » (ressort CLAQUE + `Onde` + secousse), ligne d'action « Téléchargez-la avant votre prochaine rando. », wordmark géant, bloc mentions/attributions (verbatim V10 : zone pilote Chamonix, Météo-France AROME/ARPEGE, © OpenStreetMap, Plan IGN, DIN 33466, caveat bivouac). Supprimer toute plongée blaze d'entrée : le CTA se pose PAR-DESSUS la France qui reste visible, estompée (`opacity 0.22` + voile encre `rgba(13,18,15,0.78)`). Timings depuis les props `{ debut: cta.debut, r }` : badge à `r.ctaBadge`, action à `r.ctaAction`.
- [ ] **Step 2 : brancher dans FilmCarte** (rendu quand `frame ≥ cta.debut - 10`, fondu d'entrée 10 frames).
- [ ] **Step 3 : stills** — `r.ctaBadge + 10` et dernière frame (`r.total - 5`) en 9:16 et 16:9 : mentions lisibles, safe zones, zéro emoji.
- [ ] **Step 4 : commit.**

---

### Task 12 : Mixage final + profil sonore

- [ ] **Step 1 : régénérer et mesurer** — `node --experimental-strip-types scripts/mixage.mjs` puis mesurer les crêtes par fenêtre (commande `ffmpeg volumedetect` par `atrim`, comme en V10) autour de : accroche (thumps), `r.tonnerre` (riser → tonnerre net), `r.pluie` (nappe présente mais sous la musique), `r.quatreMille` (boom doux). Ajuster les `vol` si une fenêtre est muette ou écrasante.
- [ ] **Step 2 : commit** (mixes + éventuels ajustements de volumes).

---

### Task 13 : Aperçus + GATE de validation utilisateur

- [ ] **Step 1 : contrôle garde-fous** — grep sources : aucun emoji (`grep -rP "[\x{1F300}-\x{1FAFF}]" src/` vide), « bientôt sur Android » présent, « 4 000 sentiers » présent, caveat bivouac présent, attributions présentes.
- [ ] **Step 2 : rendre les aperçus**

```bash
npx remotion render Promo-9x16 out/apercu-9x16.mp4 --codec h264 --scale 0.5 --crf 23
npx remotion render Promo-16x9 out/apercu-16x9.mp4 --codec h264 --scale 0.5 --crf 23
npx remotion render Promo-15s-9x16 out/apercu-15s-9x16.mp4 --codec h264 --scale 0.5 --crf 23
```

- [ ] **Step 3 : STOP — livrer les trois aperçus à l'utilisateur et attendre sa validation.** Aucun rendu final sans son feu vert. Itérer sur ses retours (chaque itération : modifier → re-mixer si durées touchées → re-aperçu).

---

### Task 14 (post-validation utilisateur) : rendus finaux, docs, mémoire

- [ ] **Step 1 : rendus finaux** — `npm run render:9x16`, `npm run render:16x9`, puis `npx remotion render Promo-15s-9x16 out/promo-15s-9x16.mp4 --codec h264 --crf 16`.
- [ ] **Step 2 : CLAUDE.md** — réécrire la section « Vidéo promo » : V11 « carte vivante » (durée, 3 compositions, `src/carte/`, `FilmCarte`, `reperes()`, double mix, plus de scènes S*).
- [ ] **Step 3 : mémoire persistante** — mettre à jour `promo-video-workflow.md` : V11 livrée, direction carte vivante (et pourquoi la V10 a été abandonnée), pièges (out/out, sync reperes/mixage), état des commits.
- [ ] **Step 4 : commit final.** Pas de push sans accord explicite.

---

## Self-review (faite à l'écriture)

- **Couverture spec :** DA carto (T5), récit 3 actes (T7-T10), overlays ancrés (T7-T9), vol continu (T4/T7), dézoom 4 000 (T10), CTA garde-fous (T11), audio (T2/T12), cut 15 s (défs T2 + gardes `null`), formats 9:16/16:9 (stills dédiés), suppression V10 après sauvegarde (T1/T2). Périmètre « bonus hors film » respecté (aucune tâche multi-jours/checklist/GPX).
- **Cohérence de types :** `Reperes` défini en T2 et consommé tel quel en T7-T12 ; `Pt`/`pointSurChemin` (T3) consommés en T5-T10 ; `VueCamera`/`projette` (T4) consommés en T7-T9.
- **Pas de placeholder :** seuls les polygones décoratifs (`FORETS`/`GLACIER`/`ARVE`) et le réglage fin des volumes sont laissés à l'appréciation visuelle/sonore AU STILL — c'est le processus de vérification établi, chaque tâche dit quoi contrôler.
