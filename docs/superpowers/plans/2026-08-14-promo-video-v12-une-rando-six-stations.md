# Vidéo promo V12 « Une rando, six stations » — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remplacer la vidéo promo par la V12 : la vraie app en captures d'écran réelles dans un iPhone 3D CSS façon keynote, sur fond papier vivant — 6 stations en coupes franches, 30 s + cut 15 s.

**Architecture:** `src/durees.ts` refondu (STATIONS + `reperes()`, source unique de synchro) pilote tout : scènes `src/stations/`, téléphone `src/telephone/` (coque CSS 3D + écran `<OffthreadVideo>` des clips simulateur commités dans `public/captures/`), fond `src/fond/PapierVivant.tsx`, légendes `src/cartons/Legende.tsx`, mixage `scripts/mixage.mjs`. Spec : `docs/superpowers/specs/2026-08-14-promo-video-v12-design.md`.

**Tech Stack:** Remotion 4.0.507 (React 19, TS 5.8), ffmpeg, `xcrun simctl` + Maestro pour le tournage, node:test natif (type-stripping Node 24).

## Global Constraints

- Cwd de toutes les commandes npm/npx : `tooling/promo-video` (projet **npm** autonome — jamais pnpm).
- Branche : `promo-video-v12`. **Jamais de `git push`** sans accord explicite de l'utilisateur.
- Français partout (code, commentaires, commits). **Zéro emoji** (pictos = `src/ui/icones.tsx`).
- **Aucun `filter` CSS** dans les éléments rendus ; aucun `Math.random()` / `Date.now()` — tout dérive de `useCurrentFrame` ou de pseudo-aléa seedé.
- Blaze `#c0331b` réservé au tracé/accents ; palettes de `src/theme.ts` ; fontes `FRAUNCES` / `ARCHIVO` de `src/fontes.ts`.
- Safe zones 9:16 : rien au-dessus de `height*0.075` ni sous `height*0.845`.
- Verbatims imposés : « 4 000 sentiers, déjà sur le terrain. » · « Gratuite sur iOS — bientôt sur Android » (aucune date Android, jamais « gratuit pour toujours ») · « Téléchargez-la avant votre prochaine rando. » · caveat bivouac « dès 19 h · réglementation locale à vérifier » · mentions « Météo-France AROME & ARPEGE · OpenStreetMap · Plan IGN Géoplateforme · Norme DIN 33466 / Vallée de Chamonix — zone pilote · Bivouac : réglementation locale à vérifier sur place. »
- La vidéo est **sans voix** — ne jamais proposer de VO.
- Rendus : aperçus `--scale 0.5 --crf 23` d'abord ; **rendus finaux `--crf 16` uniquement après le feu vert explicite de l'utilisateur** (GATE de la Task 11).
- `npm run mix` obligatoire après tout changement de durées — mais **ne pas lancer `npm run mix` avant la Task 9** (le script n'est réécrit qu'à ce moment-là).

---

### Task 1: Squelette V12 — stations, purge V9/V10, compositions

**Files:**
- Modify: `tooling/promo-video/src/durees.ts` (réécriture complète)
- Create: `tooling/promo-video/src/durees.test.ts`
- Modify: `tooling/promo-video/src/PromoVideo.tsx` (réécriture complète)
- Modify: `tooling/promo-video/src/Root.tsx` (réécriture complète)
- Modify: `tooling/promo-video/package.json`
- Delete: `src/scenes/` (tout le dossier), `src/cartons/` (tout le dossier), `src/nature/` (tout), `src/personnage/` (tout), `src/camera/` (tout), `src/physique.tsx`, `src/ui/Panneaux.tsx`, `src/ui/PhoneGuidage.tsx`, `src/ui/Contours.tsx`, `src/vo.ts`, `src/vo-script.ts`, `scripts/genere-vo.mjs`

**Interfaces:**
- Consumes: `src/format.ts` (`Format`, `DIMENSIONS`), `src/theme.ts` (`SOMBRE`) — inchangés.
- Produces (contrat pour TOUTES les tâches suivantes) :
  - `FPS = 30`, `interface Station { id: string; duree: number; debut: number }`
  - `STATIONS: readonly Station[]` (900 frames), `STATIONS_15: readonly Station[]` (450 frames)
  - `TOTAL_FRAMES: number`, `TOTAL_FRAMES_15: number`
  - `station(stations: readonly Station[], id: string): Station | null`
  - `reperes(stations: readonly Station[])` → `{ coupes: number[]; microCoupes: number[]; quatreMille: number | null; tonnerre: number; pleinCadre: number; pluie: number; ctaBadge: number; ctaAction: number }` (frames ABSOLUES)
  - `type StationScene = React.FC<{ station: Station; stations: readonly Station[]; format: Format }>` (défini en Task 6 dans `src/stations/index.tsx`, mais le contrat est fixé ici)

- [ ] **Step 1: Supprimer les sources V9/V10 obsolètes**

```bash
cd tooling/promo-video
git rm -r src/scenes src/cartons src/nature src/personnage src/camera
git rm src/physique.tsx src/ui/Panneaux.tsx src/ui/PhoneGuidage.tsx src/ui/Contours.tsx src/vo.ts src/vo-script.ts scripts/genere-vo.mjs
```

Garder : `src/format.ts`, `src/theme.ts`, `src/fontes.ts`, `src/index.ts`, `src/ui/icones.tsx`, `scripts/mixage.mjs` (réécrit en Task 9), tout `public/`.

- [ ] **Step 2: Réécrire `src/durees.ts`**

```ts
/**
 * SOURCE UNIQUE du montage V12 « Une rando, six stations » : stations,
 * durées et repères de synchro. Scènes, légendes et mixage audio (via
 * scripts/mixage.mjs, Node 24 type-stripping) dérivent tous d'ici : ce
 * fichier ne doit JAMAIS importer `remotion` ni React.
 *
 * Montage en COUPES FRANCHES calées sur la musique, plans inégaux exprès :
 * ample → staccato (montage éclair) → posé → climax → respiration → final.
 * La vidéo est SANS VOIX : légendes écran + musique + SFX.
 */

export const FPS = 30;

export interface StationDef {
  id: string;
  /** Durée en frames (30 fps). */
  duree: number;
}

/** Montage principal — 900 frames = 30 s pile. */
const DEFS: readonly StationDef[] = [
  { id: "appel", duree: 105 },    // 3,5 s — le papier se dessine, le téléphone entre
  { id: "preparer", duree: 180 }, // 6 s — montage éclair : 4 micro-coupes de 45 f
  { id: "guider", duree: 135 },   // 4,5 s — à plat vu de haut, le puck avance
  { id: "orage", duree: 210 },    // 7 s — climax, la SEULE plongée dans l'écran
  { id: "bivouac", duree: 150 },  // 5 s — soir doré, zones autorisées
  { id: "cta", duree: 120 },      // 4 s — face caméra, badge, mentions
];

/** Cut 15 s — 450 frames : appel écourté → orage → CTA. */
const DEFS_15: readonly StationDef[] = [
  { id: "appel", duree: 90 },
  { id: "orage", duree: 210 },
  { id: "cta", duree: 150 },
];

export interface Station extends StationDef {
  /** Frame de début dans le montage. */
  debut: number;
}

function calcule(defs: readonly StationDef[]): Station[] {
  const stations: Station[] = [];
  let curseur = 0;
  for (const def of defs) {
    stations.push({ ...def, debut: curseur });
    curseur += def.duree;
  }
  return stations;
}

export const STATIONS: readonly Station[] = calcule(DEFS);
export const STATIONS_15: readonly Station[] = calcule(DEFS_15);
export const TOTAL_FRAMES = STATIONS.reduce((s, c) => s + c.duree, 0);
export const TOTAL_FRAMES_15 = STATIONS_15.reduce((s, c) => s + c.duree, 0);

/** Station par id — null si absente du montage (cut 15 s). */
export function station(
  stations: readonly Station[],
  id: string,
): Station | null {
  return stations.find((s) => s.id === id) ?? null;
}

/** Micro-coupes du montage éclair, locales à `preparer` (4 plans de 45 f). */
export const MICRO_COUPES = [0, 45, 90, 135] as const;

/**
 * Repères ABSOLUS du montage — partagés entre scènes, légendes et
 * scripts/mixage.mjs. Calculés depuis la liste de stations passée :
 * le montage principal et le cut 15 s obtiennent chacun les leurs.
 */
export function reperes(stations: readonly Station[]) {
  const prep = station(stations, "preparer");
  const orage = station(stations, "orage");
  const cta = station(stations, "cta");
  if (!orage || !cta) throw new Error("Montage sans orage ou sans CTA");
  return {
    /** Débuts de station (hors frame 0) : un thump par coupe franche. */
    coupes: stations.slice(1).map((s) => s.debut),
    /** Micro-coupes du montage éclair (vide sur le cut 15 s). */
    microCoupes: prep ? MICRO_COUPES.map((d) => prep.debut + d) : [],
    /** Apparition de la légende « 4 000 sentiers » (accent doux). */
    quatreMille: prep ? prep.debut + 12 : null,
    tonnerre: orage.debut + 78,
    /** L'écran remplit le cadre (fin de plongée). */
    pleinCadre: orage.debut + 96,
    pluie: orage.debut + 108,
    ctaBadge: cta.debut + 30,
    ctaAction: cta.debut + 58,
  };
}
```

- [ ] **Step 3: Écrire `src/durees.test.ts`**

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FPS,
  MICRO_COUPES,
  STATIONS,
  STATIONS_15,
  TOTAL_FRAMES,
  TOTAL_FRAMES_15,
  reperes,
  station,
} from "./durees.ts";

test("montage principal : 900 frames = 30 s pile, stations contiguës", () => {
  assert.equal(TOTAL_FRAMES, 900);
  assert.equal(TOTAL_FRAMES / FPS, 30);
  let curseur = 0;
  for (const s of STATIONS) {
    assert.equal(s.debut, curseur);
    curseur += s.duree;
  }
});

test("cut 15 s : 450 frames pile, appel → orage → cta", () => {
  assert.equal(TOTAL_FRAMES_15, 450);
  assert.deepEqual(
    STATIONS_15.map((s) => s.id),
    ["appel", "orage", "cta"],
  );
});

test("repères : dans les bornes de leur station, montage principal", () => {
  const r = reperes(STATIONS);
  const orage = station(STATIONS, "orage");
  const cta = station(STATIONS, "cta");
  assert.ok(orage && cta);
  assert.equal(r.microCoupes.length, MICRO_COUPES.length);
  assert.ok(r.tonnerre > orage.debut && r.tonnerre < orage.debut + orage.duree);
  assert.ok(r.pleinCadre > r.tonnerre);
  assert.ok(r.ctaBadge > cta.debut && r.ctaAction > r.ctaBadge);
  assert.ok(r.ctaAction < cta.debut + cta.duree);
});

test("repères : le cut 15 s n'a ni micro-coupes ni quatreMille", () => {
  const r = reperes(STATIONS_15);
  assert.deepEqual(r.microCoupes, []);
  assert.equal(r.quatreMille, null);
  assert.ok(r.tonnerre < TOTAL_FRAMES_15);
});
```

- [ ] **Step 4: Réécrire `src/PromoVideo.tsx` (placeholders provisoires)**

```tsx
import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { STATIONS, type Station } from "./durees";
import { FRAUNCES } from "./fontes";
import type { Format } from "./format";
import { CLAIR } from "./theme";

/**
 * Le montage : chaque station est une <Sequence> en coupe franche.
 * Paramétré par la liste de stations : montage principal (défaut) et
 * cut 15 s partagent les mêmes scènes. Les scènes réelles remplacent
 * le placeholder au fil des tâches (registre src/stations/, Task 6).
 */
export const PromoVideo: React.FC<{
  format: Format;
  stations?: readonly Station[];
  /** Piste masterisée correspondant au montage (scripts/mixage.mjs). */
  audioSrc?: string;
}> = ({ format, stations = STATIONS, audioSrc = "audio/mix.m4a" }) => {
  return (
    <AbsoluteFill style={{ backgroundColor: CLAIR.paper }}>
      {stations.map((st) => (
        <Sequence key={st.id} from={st.debut} durationInFrames={st.duree} name={st.id}>
          <AbsoluteFill
            style={{
              backgroundColor: CLAIR.paper,
              alignItems: "center",
              justifyContent: "center",
              fontFamily: FRAUNCES,
              fontSize: 64,
              color: CLAIR.ink,
            }}>
            {st.id} — {st.duree} f
          </AbsoluteFill>
        </Sequence>
      ))}
      <Audio src={staticFile(audioSrc)} />
    </AbsoluteFill>
  );
};
```

(Le `<Audio>` pointe le mix V10 encore présent — il sera régénéré en Task 9 ; sa durée ne borne pas le rendu.)

- [ ] **Step 5: Réécrire `src/Root.tsx`**

```tsx
import { Composition } from "remotion";
import { FPS, STATIONS_15, TOTAL_FRAMES, TOTAL_FRAMES_15 } from "./durees";
import { DIMENSIONS } from "./format";
import { PromoVideo } from "./PromoVideo";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="Promo-9x16"
        component={PromoVideo}
        durationInFrames={TOTAL_FRAMES}
        fps={FPS}
        width={DIMENSIONS["9x16"].largeur}
        height={DIMENSIONS["9x16"].hauteur}
        defaultProps={{ format: "9x16" as const }}
      />
      <Composition
        id="Promo-16x9"
        component={PromoVideo}
        durationInFrames={TOTAL_FRAMES}
        fps={FPS}
        width={DIMENSIONS["16x9"].largeur}
        height={DIMENSIONS["16x9"].hauteur}
        defaultProps={{ format: "16x9" as const }}
      />
      {/* Cut 15 s pour Reels/TikTok : appel écourté → orage → CTA. */}
      <Composition
        id="Promo-15s-9x16"
        component={PromoVideo}
        durationInFrames={TOTAL_FRAMES_15}
        fps={FPS}
        width={DIMENSIONS["9x16"].largeur}
        height={DIMENSIONS["9x16"].hauteur}
        defaultProps={{
          format: "9x16" as const,
          stations: STATIONS_15,
          audioSrc: "audio/mix-15.m4a",
        }}
      />
    </>
  );
};
```

- [ ] **Step 6: Mettre à jour `package.json`**

Version `12.0.0`, description « Vidéo de lancement En Plein Air — motion design Remotion (V12 : captures réelles, six stations) », scripts :

```json
{
  "studio": "remotion studio",
  "render:9x16": "remotion render Promo-9x16 out/promo-9x16.mp4 --codec h264 --crf 16",
  "render:16x9": "remotion render Promo-16x9 out/promo-16x9.mp4 --codec h264 --crf 16",
  "render:15s": "remotion render Promo-15s-9x16 out/promo-15s-9x16.mp4 --codec h264 --crf 16",
  "test": "node --experimental-strip-types --test src/durees.test.ts src/telephone/poses.test.ts",
  "mix": "node --experimental-strip-types scripts/mixage.mjs"
}
```

(Supprimer le script `vo`. `poses.test.ts` n'existe pas encore : jusqu'à la Task 3, lancer les tests avec `node --experimental-strip-types --test src/durees.test.ts`.)

- [ ] **Step 7: Vérifier**

```bash
node --experimental-strip-types --test src/durees.test.ts   # 4 tests PASS
npx tsc --noEmit                                            # 0 erreur
npx remotion still Promo-9x16 out/verif/t1-f0.png --frame 0 # placeholder « appel »
```

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat(promo-video): squelette V12 — stations, purge V9/V10, 3 compositions"
```

---

### Task 2: Fond « papier vivant »

**Files:**
- Create: `tooling/promo-video/src/fond/PapierVivant.tsx`

**Interfaces:**
- Consumes: `CLAIR`/`SOMBRE` de `src/theme.ts`, `useCurrentFrame` (frame LOCALE à la séquence).
- Produces: `PapierVivant: React.FC<{ ambiance?: "jour" | "voile" | "soir"; progression?: number }>` — fond plein cadre ; `progression` (0→1, défaut 1) dose la teinte voile/soir par-dessus le jour.

- [ ] **Step 1: Écrire `src/fond/PapierVivant.tsx`**

```tsx
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { CLAIR } from "../theme";

/**
 * Le décor de la V12 : papier chaud de la marque, grandes courbes de
 * niveau en filigrane qui dérivent très lentement — jamais figées.
 * `ambiance` pose la lumière du récit par touches (voile d'orage, soir
 * doré) sans changer d'univers ; `progression` la dose (0 → 1).
 * Pseudo-aléa SEEDÉ uniquement (déterministe au rendu).
 */

function bruit(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Une courbe de niveau : chemin SVG ondulé, généré une fois par graine. */
function courbe(graine: number, largeur: number, y: number): string {
  const pas = largeur / 6;
  let d = `M ${-pas} ${y + (bruit(graine) - 0.5) * 60}`;
  for (let i = 0; i <= 7; i += 1) {
    const cx = i * pas - pas / 2;
    const cy = y + (bruit(graine + i * 7.3) - 0.5) * 90;
    const px = i * pas;
    const py = y + (bruit(graine + i * 13.7) - 0.5) * 60;
    d += ` Q ${cx} ${cy} ${px} ${py}`;
  }
  return d;
}

const AMBIANCES = {
  jour: null,
  voile:
    "linear-gradient(180deg, rgba(90,100,112,0.34) 0%, rgba(90,100,112,0.10) 55%, rgba(90,100,112,0.22) 100%)",
  soir:
    "linear-gradient(120deg, rgba(243,217,164,0.42) 0%, rgba(232,182,120,0.26) 55%, rgba(120,90,40,0.18) 100%)",
} as const;

export const PapierVivant: React.FC<{
  ambiance?: keyof typeof AMBIANCES;
  progression?: number;
}> = ({ ambiance = "jour", progression = 1 }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const nbCourbes = 9;
  const teinte = AMBIANCES[ambiance];

  return (
    <AbsoluteFill style={{ backgroundColor: CLAIR.paper }}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: "absolute", inset: 0, opacity: 0.5 }}>
        {Array.from({ length: nbCourbes }, (_, i) => {
          // Dérive lente et déphasée par courbe : le papier respire.
          const dx = Math.sin(frame * 0.006 + i * 1.7) * 9;
          const dy = Math.cos(frame * 0.004 + i * 2.3) * 5;
          return (
            <path
              key={i}
              d={courbe(i * 31.7, width, ((i + 0.5) / nbCourbes) * height)}
              fill="none"
              stroke={CLAIR.contour}
              strokeWidth={i % 3 === 0 ? 2.4 : 1.4}
              transform={`translate(${dx} ${dy})`}
            />
          );
        })}
      </svg>
      {teinte ? (
        <AbsoluteFill
          style={{ background: teinte, opacity: Math.min(1, Math.max(0, progression)) }}
        />
      ) : null}
    </AbsoluteFill>
  );
};
```

- [ ] **Step 2: Brancher provisoirement dans le placeholder de `PromoVideo.tsx`**

Dans le placeholder de la Task 1, remplacer le `backgroundColor` du fond de séquence par `<PapierVivant />` derrière le texte (le placeholder disparaît en Task 6 — ce branchement sert uniquement à VOIR le fond).

- [ ] **Step 3: Vérifier aux stills**

```bash
npx tsc --noEmit
npx remotion still Promo-9x16 out/verif/t2-jour.png --frame 30
npx remotion still Promo-9x16 out/verif/t2-drift.png --frame 90
```

Lire les deux PNG : courbes filigranes visibles mais discrètes, positions différentes entre f30 et f90 (dérive), aucun aplat cassé.

- [ ] **Step 4: Commit**

```bash
git add src/fond/PapierVivant.tsx src/PromoVideo.tsx
git commit -m "feat(promo-video): fond papier vivant (courbes filigranes en dérive lente)"
```

---

### Task 3: Téléphone 3D CSS — coque, écran, poses

**Files:**
- Create: `tooling/promo-video/src/telephone/poses.ts`
- Create: `tooling/promo-video/src/telephone/poses.test.ts`
- Create: `tooling/promo-video/src/telephone/Telephone.tsx`
- Create: `tooling/promo-video/src/telephone/Ecran.tsx`
- Modify: `tooling/promo-video/package.json` (le script `test` couvre maintenant `poses.test.ts` — déjà écrit ainsi en Task 1)

**Interfaces:**
- Consumes: `COQUE` de `src/theme.ts`.
- Produces:
  - `interface Pose { x: number; y: number; echelle: number; rotX: number; rotY: number; rotZ: number }`
  - `POSE_NEUTRE: Pose` (tout à 0, echelle 1)
  - `melange(a: Pose, b: Pose, t: number): Pose` (t clampé [0,1])
  - `derive(frame: number, amplitude: number): Pose` (deltas bornés par `amplitude`, déterministe)
  - `ajoute(a: Pose, b: Pose): Pose`
  - `Telephone: React.FC<{ pose: Pose; largeur: number; children: React.ReactNode }>` — coque 3D centrée cadre, l'écran = `children`
  - `Ecran: React.FC<{ src?: string; depuisSeconde?: number }>` — capture `<OffthreadVideo>` muette plein écran de coque ; sans `src`, aplat papier (permet de construire avant le tournage)

- [ ] **Step 1: Écrire `src/telephone/poses.ts`**

```ts
/**
 * Poses du téléphone : position, échelle et rotations 3D. Pures et sans
 * dépendance — testées en node:test. La dérive lente (le téléphone n'est
 * JAMAIS statique) est une somme de sinus déphasés, déterministe.
 */

export interface Pose {
  x: number;
  y: number;
  echelle: number;
  rotX: number;
  rotY: number;
  rotZ: number;
}

export const POSE_NEUTRE: Pose = { x: 0, y: 0, echelle: 1, rotX: 0, rotY: 0, rotZ: 0 };

function clamp01(t: number): number {
  return Math.min(1, Math.max(0, t));
}

/** Interpolation linéaire champ à champ (l'easing se fait en amont). */
export function melange(a: Pose, b: Pose, t: number): Pose {
  const k = clamp01(t);
  return {
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
    echelle: a.echelle + (b.echelle - a.echelle) * k,
    rotX: a.rotX + (b.rotX - a.rotX) * k,
    rotY: a.rotY + (b.rotY - a.rotY) * k,
    rotZ: a.rotZ + (b.rotZ - a.rotZ) * k,
  };
}

/** Somme champ à champ (pose de base + dérive, + secousse éventuelle). */
export function ajoute(a: Pose, b: Pose): Pose {
  return {
    x: a.x + b.x,
    y: a.y + b.y,
    echelle: a.echelle * b.echelle,
    rotX: a.rotX + b.rotX,
    rotY: a.rotY + b.rotY,
    rotZ: a.rotZ + b.rotZ,
  };
}

/**
 * Dérive lente : rotations et translations bornées par `amplitude`
 * (degrés pour les rotations, `amplitude*4` px pour x/y), échelle 1.
 * Fréquences incommensurables : le mouvement ne boucle pas visiblement.
 */
export function derive(frame: number, amplitude: number): Pose {
  return {
    x: Math.sin(frame * 0.021) * amplitude * 4,
    y: Math.cos(frame * 0.017) * amplitude * 3,
    echelle: 1,
    rotX: Math.sin(frame * 0.013 + 1.1) * amplitude,
    rotY: Math.cos(frame * 0.019 + 0.4) * amplitude * 1.4,
    rotZ: Math.sin(frame * 0.009 + 2.6) * amplitude * 0.5,
  };
}
```

- [ ] **Step 2: Écrire `src/telephone/poses.test.ts` et le lancer (il doit passer)**

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { POSE_NEUTRE, ajoute, derive, melange } from "./poses.ts";

test("melange : bornes exactes et clamp", () => {
  const b = { x: 10, y: -6, echelle: 2, rotX: 8, rotY: -12, rotZ: 3 };
  assert.deepEqual(melange(POSE_NEUTRE, b, 0), POSE_NEUTRE);
  assert.deepEqual(melange(POSE_NEUTRE, b, 1), b);
  assert.deepEqual(melange(POSE_NEUTRE, b, 1.7), b);
  assert.equal(melange(POSE_NEUTRE, b, 0.5).x, 5);
});

test("derive : bornée par l'amplitude, déterministe, jamais figée", () => {
  for (const f of [0, 17, 230, 899]) {
    const p = derive(f, 2);
    assert.ok(Math.abs(p.rotX) <= 2 && Math.abs(p.rotY) <= 2.8);
    assert.ok(Math.abs(p.x) <= 8 && Math.abs(p.y) <= 6);
    assert.deepEqual(derive(f, 2), p);
  }
  assert.notDeepEqual(derive(10, 2), derive(50, 2));
});

test("ajoute : additive sur les angles, multiplicative sur l'échelle", () => {
  const a = { ...POSE_NEUTRE, rotY: 10, echelle: 2 };
  const b = { ...POSE_NEUTRE, rotY: -4, echelle: 1.5 };
  const s = ajoute(a, b);
  assert.equal(s.rotY, 6);
  assert.equal(s.echelle, 3);
});
```

Run: `npm test` — Expected: 7 tests PASS (4 durees + 3 poses).

- [ ] **Step 3: Écrire `src/telephone/Telephone.tsx`**

```tsx
import { COQUE } from "../theme";
import type { Pose } from "./poses";

/** Ratio hauteur/largeur de la coque (proche iPhone 16 Pro). */
export const RATIO_COQUE = 2.16;

/**
 * L'iPhone 3D façon keynote — CSS pur (perspective + rotations), pas de
 * three.js. Coque encre, Dynamic Island, reflet fixe, ombres portées en
 * box-shadow étagés (PAS de filter CSS). L'écran (children, en général
 * <Ecran/>) est rogné au borderRadius intérieur.
 */
export const Telephone: React.FC<{
  pose: Pose;
  /** Largeur de la coque en px du cadre. */
  largeur: number;
  children: React.ReactNode;
}> = ({ pose, largeur, children }) => {
  const hauteur = largeur * RATIO_COQUE;
  const lisere = largeur * 0.018;
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        perspective: 1500,
        perspectiveOrigin: "50% 45%",
        pointerEvents: "none",
      }}>
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: largeur,
          height: hauteur,
          transform:
            `translate(-50%, -50%) translate(${pose.x}px, ${pose.y}px) ` +
            `scale(${pose.echelle}) rotateX(${pose.rotX}deg) ` +
            `rotateY(${pose.rotY}deg) rotateZ(${pose.rotZ}deg)`,
          borderRadius: largeur * 0.16,
          background: COQUE,
          padding: lisere,
          boxShadow:
            "0 8px 18px rgba(29,36,30,0.18), 0 30px 60px rgba(29,36,30,0.22), " +
            "0 60px 120px rgba(29,36,30,0.14)",
        }}>
        <div
          style={{
            width: "100%",
            height: "100%",
            borderRadius: largeur * 0.145,
            overflow: "hidden",
            position: "relative",
            background: "#0b0f0c",
          }}>
          {children}
          {/* Dynamic Island */}
          <div
            style={{
              position: "absolute",
              top: largeur * 0.028,
              left: "50%",
              transform: "translateX(-50%)",
              width: largeur * 0.24,
              height: largeur * 0.062,
              borderRadius: 999,
              background: "#050705",
            }}
          />
          {/* Reflet fixe de la vitre */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                "linear-gradient(115deg, rgba(255,253,246,0.10) 0%, " +
                "rgba(255,253,246,0.03) 30%, rgba(255,253,246,0) 55%)",
            }}
          />
        </div>
      </div>
    </div>
  );
};
```

- [ ] **Step 4: Écrire `src/telephone/Ecran.tsx`**

```tsx
import { OffthreadVideo, staticFile } from "remotion";
import { FPS } from "../durees";
import { CLAIR } from "../theme";

/**
 * L'écran du téléphone : une capture simulateur réelle (public/captures/),
 * muette — tout l'audio vient du mix. Sans `src`, aplat papier : permet de
 * monter les stations avant (ou sans) le tournage.
 */
export const Ecran: React.FC<{
  /** Chemin sous public/, ex. "captures/guider.mp4". */
  src?: string;
  /** Décalage de lecture dans le clip, en secondes. */
  depuisSeconde?: number;
}> = ({ src, depuisSeconde = 0 }) => {
  if (!src) {
    return <div style={{ width: "100%", height: "100%", background: CLAIR.paperSunken }} />;
  }
  return (
    <OffthreadVideo
      src={staticFile(src)}
      muted
      startFrom={Math.round(depuisSeconde * FPS)}
      style={{ width: "100%", height: "100%", objectFit: "cover" }}
    />
  );
};
```

- [ ] **Step 5: Vérifier au still (écran sans src pour l'instant)**

Brancher temporairement dans le placeholder d'une station de `PromoVideo.tsx` : `<Telephone pose={ajoute(POSE_NEUTRE, derive(frame, 1.5))} largeur={width * 0.5}><Ecran /></Telephone>` puis :

```bash
npx tsc --noEmit && npm test
npx remotion still Promo-9x16 out/verif/t3-coque.png --frame 150
npx remotion still Promo-16x9 out/verif/t3-coque-16x9.png --frame 150
```

Lire les PNG : coque crédible (proportions, Dynamic Island, reflet), ombre douce sur le papier, pas d'artefact de perspective.

- [ ] **Step 6: Commit**

```bash
git add src/telephone/ src/PromoVideo.tsx
git commit -m "feat(promo-video): téléphone 3D CSS — coque, écran capture, poses testées"
```

---

### Task 4: Tournage des captures réelles

**Files:**
- Create: `tooling/promo-video/captures/tournage.sh` (exécutable)
- Create: `tooling/promo-video/captures/flows/*.yaml` (un par clip)
- Create: `tooling/promo-video/captures/README.md`
- Create: `tooling/promo-video/public/captures/*.mp4` (9 clips, COMMITÉS)

**Interfaces:**
- Consumes: dev build `app.koumalabs.enpleinair` installé sur simulateur iOS (voir skill `apps/mobile:verify`), Metro pointé sur l'API de prod.
- Produces: clips h264 muets, largeur 1080, `pix_fmt yuv420p`, dans `public/captures/` : `appel.mp4` (~5 s), `prep-carte.mp4`, `prep-filtres.mp4`, `prep-checklist.mp4`, `prep-horsligne.mp4` (~3 s chacun), `guider.mp4` (~6 s), `orage.mp4` (~8 s), `bivouac.mp4` (~6 s), `cta.mp4` (~5 s). Les tâches 6-8 les référencent par ces noms exacts.

Écart au spec assumé : le spec disait « gestes à la main, Maestro si retakes » — l'exécution étant faite par agents (pas de main), les interactions passent par Maestro d'emblée ; les flows restent des outils de tournage (dans `tooling/promo-video/captures/`, PAS dans la suite de tests `apps/mobile/maestro/`).

- [ ] **Step 1: Démarrer la pile de tournage**

```bash
# Metro sur l'API de PROD (lecture seule) — depuis apps/mobile :
cd apps/mobile
EXPO_PUBLIC_API_URL=https://api.enpleinair.koumalabs.org/v1 pnpm start   # en arrière-plan
export JAVA_HOME=/opt/homebrew/opt/openjdk                                # requis par maestro
xcrun simctl bootstatus booted -b                                         # simulateur démarré
xcrun simctl location booted set 45.94,6.80
xcrun simctl status_bar booted override --time "9:41" --batteryState charged --batteryLevel 100 --cellularBars 4 --operatorName ""
```

Si un écran demande un compte (favoris, trips) : créer un compte démo via l'UI d'inscription (mot de passe ≥ 12 caractères) — s'inspirer de `apps/mobile/maestro/01-inscription.yaml`. Les clips prévus (carte, filtres, guide-sac, fiche sentier, guidage, zones) ne devraient pas l'exiger.

- [ ] **Step 2: Écrire `captures/tournage.sh`**

```bash
#!/usr/bin/env bash
# Tournage des clips V12 : enregistre le simulateur pendant qu'un flow
# Maestro joue la scène, puis post-traite (rognage, largeur 1080, muet).
# Usage : ./tournage.sh <nom> <flow.yaml> <duree_s> [debut_rognage_s]
set -euo pipefail
cd "$(dirname "$0")"

NOM="$1"; FLOW="$2"; DUREE="$3"; DEBUT="${4:-0}"
BRUT="brut/${NOM}-brut.mp4"
mkdir -p brut ../public/captures

xcrun simctl io booted recordVideo --codec h264 --mask ignored "$BRUT" &
REC=$!
sleep 1
maestro test "flows/${FLOW}"
sleep 1
kill -INT "$REC"; wait "$REC" || true

ffmpeg -y -ss "$DEBUT" -t "$DUREE" -i "$BRUT" -an \
  -vf "scale=1080:-2" -c:v libx264 -crf 18 -pix_fmt yuv420p \
  "../public/captures/${NOM}.mp4"
echo "OK : public/captures/${NOM}.mp4"
```

`chmod +x captures/tournage.sh`. Ajouter `tooling/promo-video/captures/brut/` au `.gitignore` du projet (les bruts ne se committent pas).

- [ ] **Step 3: Écrire les flows (sélecteurs réels de `apps/mobile/maestro/`)**

Modèle — `captures/flows/appel.yaml` (les autres suivent la même tête) :

```yaml
# Clip « appel » : lancement de l'app, la carte de Chamonix se pose.
appId: app.koumalabs.enpleinair
---
- launchApp:
    stopApp: true
- runFlow:
    when:
      visible:
        id: "welcome-screen"
    commands:
      - tapOn:
          id: "welcome-explore"
- extendedWaitUntil:
    visible: "Rechercher un sentier ou un lieu…"
    timeout: 20000
- waitForAnimationToEnd:
    timeout: 6000
```

Les autres flows, même préambule (launchApp + welcome + attente carte) puis :
- `prep-carte.yaml` : deux `swipe` lents sur la carte (ex. `start: 50%, 60%`, `end: 50%, 40%`, `duration: 1200`) — l'exploration.
- `prep-filtres.yaml` : `tapOn: {id: "explore-toggle-mode"}` puis `tapOn: {id: "chip-effort-1"}`, pause, `tapOn: {id: "chip-effort-2"}` — le filtre par niveau (sélecteurs vus dans `apps/mobile/maestro/03-filtres.yaml`).
- `prep-checklist.yaml` : ouvrir l'écran guide de sac (`apps/mobile/src/app/guide-sac.tsx` — trouver le point d'entrée dans l'UI, probablement depuis le profil ou une fiche), cocher 2-3 items au tap.
- `prep-horsligne.yaml` : ouvrir une fiche sentier (tap marqueur comme `04-explorer.yaml`, puis « Voir la fiche »), déclencher le téléchargement hors-ligne, laisser la progression visible.
- `guider.yaml` : comme `apps/mobile/maestro/02-sentier-guidage.yaml` (setLocation départ Lac Cornu `45.924038,6.86319`, purge de sortie active, démarrage du guidage) puis laisser tourner 8 s — pendant lesquelles le script de tournage fait avancer la position (Step 4).
- `orage.yaml` : fiche sentier → section météo (scroll lent jusqu'aux fenêtres météo), pause 4 s.
- `bivouac.yaml` : comme `apps/mobile/maestro/14-zones-bivouac.yaml` — activer la couche zones bivouac sur la carte, pause.
- `cta.yaml` : carte posée, un pan très lent, rien d'autre.

Les ids exacts se vérifient au tournage contre l'app qui tourne (`maestro studio` au besoin) ; s'appuyer d'abord sur les flows existants cités.

- [ ] **Step 4: Tourner les 9 clips**

```bash
cd tooling/promo-video/captures
./tournage.sh appel appel.yaml 5 1
./tournage.sh prep-carte prep-carte.yaml 3 0.5
./tournage.sh prep-filtres prep-filtres.yaml 3 0.5
./tournage.sh prep-checklist prep-checklist.yaml 3 0.5
./tournage.sh prep-horsligne prep-horsligne.yaml 3 0.5
# guider : la position avance pendant l'enregistrement (terminal séparé,
# lancé juste après le début du flow) :
xcrun simctl location booted start --speed=1.4 --distance=25 45.924038,6.86319 45.925,6.8655 45.9262,6.868 &
./tournage.sh guider guider.yaml 6 2
xcrun simctl location booted set 45.94,6.80   # on repose la position d'ambiance
./tournage.sh orage orage.yaml 8 1
./tournage.sh bivouac bivouac.yaml 6 1
./tournage.sh cta cta.yaml 5 1
```

**Orage — état météo :** si la météo réelle du jour ne montre ni « défavorable » ni « orage » dans les fenêtres météo de la fiche, basculer en repli local : `make db-up && make api` avec `EPA_WEATHER_URL` pointé sur un petit serveur local (ex. `python3 -m http.server` servant un JSON Open-Meteo orageux enregistré — CAPE forte, code temps orage), Metro relancé sur `http://localhost:8781/v1`, et re-tourner UNIQUEMENT `orage.mp4`. Documenter le choix retenu dans `captures/README.md`.

- [ ] **Step 5: Contrôler chaque clip**

```bash
for f in ../public/captures/*.mp4; do ffprobe -v error -show_entries stream=width,height,duration -of csv "$f"; done
```

Extraire une frame de chaque (`ffmpeg -ss 1 -i clip.mp4 -frames:v 1 out.png`) et LIRE les images : bon écran, barre de statut propre (9:41, pas d'opérateur), pas de données personnelles, pas d'écran d'erreur.

- [ ] **Step 6: Écrire `captures/README.md`**

Documenter : pile requise (Metro + env prod, simulateur, JAVA_HOME), l'usage de `tournage.sh`, la liste clip → flow → durée, le repli météo locale, et la règle « bruts jamais commités ».

- [ ] **Step 7: Commit**

```bash
git add captures/ public/captures/ .gitignore
git commit -m "feat(promo-video): tournage V12 — 9 captures réelles simulateur + outillage"
```

---

### Task 5: Légendes discrètes + wordmark

**Files:**
- Create: `tooling/promo-video/src/cartons/Legende.tsx`
- Modify: `tooling/promo-video/src/PromoVideo.tsx` (monter la couche)

**Interfaces:**
- Consumes: `reperes`, `station`, `Station` de `durees.ts` ; `FRAUNCES`/`ARCHIVO` ; `CLAIR`.
- Produces: `Legendes: React.FC<{ stations: readonly Station[] }>` (couche fixe au-dessus du montage, frames ABSOLUES) et `Wordmark: React.FC<{ stations: readonly Station[] }>` — tous deux montés par `PromoVideo`.

- [ ] **Step 1: Écrire `src/cartons/Legende.tsx`**

```tsx
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { reperes, station, type Station } from "../durees";
import { ARCHIVO, FRAUNCES } from "../fontes";
import { CLAIR } from "../theme";

/**
 * Les légendes de la V12 : UNE ligne discrète à la fois, en continu —
 * elles nomment ce que l'écran montre, les captures portent le récit.
 * Couche fixe (frames absolues). La station CTA gère ses propres textes.
 */

interface Ligne {
  stationId: string;
  texte: string;
  /** Sous-ligne (caveat) affichée plus petit DANS la même pastille —
   * garde le tout au-dessus de la safe zone basse. */
  sous?: string;
  /** Fenêtre locale à la station (frames). */
  debut: number;
  fin: number;
}

const LIGNES: readonly Ligne[] = [
  { stationId: "appel", texte: "La montagne, sans réseau ni hasard.", debut: 20, fin: 200 },
  { stationId: "preparer", texte: "4 000 sentiers, déjà sur le terrain.", debut: 12, fin: 174 },
  { stationId: "guider", texte: "Le tracé vous suit, pas l'inverse.", debut: 10, fin: 129 },
  { stationId: "orage", texte: "Météo montagne. Consultable hors ligne.", debut: 14, fin: 204 },
  {
    stationId: "bivouac",
    texte: "Bivouac : les zones autorisées.",
    sous: "dès 19 h · réglementation locale à vérifier",
    debut: 10,
    fin: 144,
  },
];

export const Legendes: React.FC<{ stations: readonly Station[] }> = ({ stations }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const vertical = height > width;
  const taille = width * (vertical ? 0.038 : 0.024);

  for (const ligne of LIGNES) {
    const st = station(stations, ligne.stationId);
    if (!st) continue;
    const local = frame - st.debut;
    // La fenêtre se clampe sur la durée réelle (cut 15 s : stations écourtées).
    const fin = Math.min(ligne.fin, st.duree - 6);
    if (local < ligne.debut || local > fin) continue;
    const entree = interpolate(local, [ligne.debut, ligne.debut + 10], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const sortie = interpolate(local, [fin - 8, fin], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    return (
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: height * (vertical ? 0.165 : 0.1),
          display: "flex",
          justifyContent: "center",
          opacity: Math.min(entree, sortie),
          transform: `translateY(${(1 - entree) * 10}px)`,
          pointerEvents: "none",
        }}>
        <span
          style={{
            display: "inline-block",
            textAlign: "center",
            fontFamily: ARCHIVO,
            fontWeight: 600,
            fontSize: taille,
            letterSpacing: "0.01em",
            color: CLAIR.ink,
            backgroundColor: "rgba(255,253,246,0.82)",
            borderRadius: taille * 0.55,
            padding: `${taille * 0.32}px ${taille * 0.8}px`,
          }}>
          {ligne.texte}
          {ligne.sous ? (
            <span
              style={{
                display: "block",
                fontWeight: 400,
                fontSize: taille * 0.62,
                color: CLAIR.inkSoft,
                marginTop: taille * 0.18,
              }}>
              {ligne.sous}
            </span>
          ) : null}
        </span>
      </div>
    );
  }
  return null;
};

/**
 * Wordmark discret en haut de cadre, présent DÈS LA FRAME 0 (vignette de
 * feed brandée — leçon V11). Il s'efface pendant le plein cadre de l'orage
 * et revient à la coupe bivouac (ou CTA sur le cut 15 s).
 */
export const Wordmark: React.FC<{ stations: readonly Station[] }> = ({ stations }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const r = reperes(stations);
  const orage = station(stations, "orage");
  const apres = stations.find((s) => orage && s.debut > orage.debut);
  const opacite =
    orage && apres
      ? interpolate(
          frame,
          [r.tonnerre, r.pleinCadre, apres.debut - 1, apres.debut + 8],
          [1, 0, 0, 1],
          { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
        )
      : 1;
  return (
    <div
      style={{
        position: "absolute",
        top: height * 0.078,
        left: 0,
        right: 0,
        textAlign: "center",
        fontFamily: FRAUNCES,
        fontWeight: 900,
        fontSize: width * 0.036,
        color: CLAIR.ink,
        opacity: opacite,
        pointerEvents: "none",
      }}>
      En Plein Air
    </div>
  );
};
```

- [ ] **Step 2: Monter dans `PromoVideo.tsx`**

Après les `<Sequence>`, avant `<Audio>` :

```tsx
<Wordmark stations={stations} />
<Legendes stations={stations} />
```

- [ ] **Step 3: Vérifier aux stills**

```bash
npx tsc --noEmit
npx remotion still Promo-9x16 out/verif/t5-f0.png --frame 0        # wordmark visible dès f0
npx remotion still Promo-9x16 out/verif/t5-preparer.png --frame 140 # légende 4 000 sentiers
npx remotion still Promo-15s-9x16 out/verif/t5-cut.png --frame 40   # légende appel, clampée
```

Lire les PNG : wordmark au-dessus de la safe zone haute, légende AU-DESSUS de `height*0.845`, verbatim « 4 000 sentiers, déjà sur le terrain. » exact.

- [ ] **Step 4: Commit**

```bash
git add src/cartons/Legende.tsx src/PromoVideo.tsx
git commit -m "feat(promo-video): légendes discrètes en continu + wordmark dès la frame 0"
```

---

### Task 6: Stations 1-2 — l'appel et le montage éclair

**Files:**
- Create: `tooling/promo-video/src/stations/index.tsx`
- Create: `tooling/promo-video/src/stations/StationAppel.tsx`
- Create: `tooling/promo-video/src/stations/StationPreparer.tsx`
- Modify: `tooling/promo-video/src/PromoVideo.tsx` (registre à la place du placeholder)

**Interfaces:**
- Consumes: `PapierVivant`, `Telephone`/`Ecran`/poses, `MICRO_COUPES`, clips `captures/appel.mp4`, `captures/prep-*.mp4`.
- Produces: `src/stations/index.tsx` exporte `type StationScene = React.FC<{ station: Station; stations: readonly Station[]; format: Format }>`, `SCENES: Record<string, StationScene>` et `StationPlaceholder: StationScene` (les stations pas encore écrites tombent dessus).

- [ ] **Step 1: Écrire `src/stations/index.tsx`**

```tsx
import { AbsoluteFill } from "remotion";
import type { Station } from "../durees";
import { FRAUNCES } from "../fontes";
import type { Format } from "../format";
import { PapierVivant } from "../fond/PapierVivant";
import { CLAIR } from "../theme";
import { StationAppel } from "./StationAppel";
import { StationPreparer } from "./StationPreparer";

export type StationScene = React.FC<{
  station: Station;
  stations: readonly Station[];
  format: Format;
}>;

/** Aplat de travail pour les stations pas encore écrites. */
export const StationPlaceholder: StationScene = ({ station }) => (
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
      {station.id}
    </AbsoluteFill>
  </AbsoluteFill>
);

export const SCENES: Record<string, StationScene> = {
  appel: StationAppel,
  preparer: StationPreparer,
};
```

Dans `PromoVideo.tsx`, remplacer le contenu placeholder de chaque `<Sequence>` par :

```tsx
const Scene = SCENES[st.id] ?? StationPlaceholder;
// …
<Scene station={st} stations={stations} format={format} />
```

- [ ] **Step 2: Écrire `src/stations/StationAppel.tsx`**

```tsx
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { PapierVivant } from "../fond/PapierVivant";
import { Ecran } from "../telephone/Ecran";
import { Telephone } from "../telephone/Telephone";
import { ajoute, derive, melange, type Pose } from "../telephone/poses";
import type { StationScene } from "./index";

/** Poses d'entrée : hors cadre à droite, incliné → posé aux trois quarts. */
const ENTREE: Pose = { x: 620, y: 90, echelle: 0.92, rotX: 4, rotY: -26, rotZ: 7 };
const POSEE: Pose = { x: 40, y: 0, echelle: 1, rotX: 3, rotY: -9, rotZ: 1.5 };

export const StationAppel: StationScene = ({ station, format }) => {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();
  // Glissade d'entrée sur ~1,6 s, easing sorti doux — le plan reste ample.
  const t = interpolate(frame, [0, 48], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const pose = ajoute(melange(ENTREE, POSEE, t), derive(frame, 1.2));
  return (
    <>
      <PapierVivant />
      <Telephone pose={pose} largeur={width * (format === "9x16" ? 0.52 : 0.24)}>
        <Ecran src="captures/appel.mp4" depuisSeconde={0} />
      </Telephone>
    </>
  );
};
```

- [ ] **Step 3: Écrire `src/stations/StationPreparer.tsx`**

```tsx
import { useCurrentFrame, useVideoConfig } from "remotion";
import { MICRO_COUPES } from "../durees";
import { PapierVivant } from "../fond/PapierVivant";
import { Ecran } from "../telephone/Ecran";
import { Telephone } from "../telephone/Telephone";
import { ajoute, derive, type Pose } from "../telephone/poses";
import type { StationScene } from "./index";

/**
 * Le montage éclair : 4 micro-coupes de 45 frames calées sur le beat —
 * carte → filtres → checklist → hors-ligne. À chaque micro-coupe le
 * téléphone CHANGE franchement d'angle (coupe franche, pas de morphing).
 */
const PLANS: readonly { src: string; pose: Pose }[] = [
  { src: "captures/prep-carte.mp4", pose: { x: -30, y: 10, echelle: 1, rotX: 2, rotY: 14, rotZ: -2 } },
  { src: "captures/prep-filtres.mp4", pose: { x: 40, y: -12, echelle: 1.04, rotX: 5, rotY: -16, rotZ: 2.5 } },
  { src: "captures/prep-checklist.mp4", pose: { x: -20, y: 0, echelle: 1.02, rotX: -3, rotY: 10, rotZ: -3 } },
  { src: "captures/prep-horsligne.mp4", pose: { x: 25, y: 8, echelle: 1.06, rotX: 4, rotY: -12, rotZ: 1.5 } },
];

export const StationPreparer: StationScene = ({ format }) => {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();
  // Index du micro-plan courant (45 f chacun, dernier tient jusqu'à la fin).
  const index = Math.min(
    PLANS.length - 1,
    MICRO_COUPES.filter((c) => frame >= c).length - 1,
  );
  const plan = PLANS[index];
  if (!plan) return null;
  const local = frame - (MICRO_COUPES[index] ?? 0);
  return (
    <>
      <PapierVivant />
      <Telephone
        pose={ajoute(plan.pose, derive(local + index * 100, 1))}
        largeur={width * (format === "9x16" ? 0.54 : 0.25)}>
        <Ecran src={plan.src} depuisSeconde={0.3} />
      </Telephone>
    </>
  );
};
```

- [ ] **Step 4: Vérifier aux stills (lire chaque image)**

```bash
npx tsc --noEmit && npm test
npx remotion still Promo-9x16 out/verif/t6-appel.png --frame 60
npx remotion still Promo-9x16 out/verif/t6-prep1.png --frame 130   # micro-plan carte
npx remotion still Promo-9x16 out/verif/t6-prep2.png --frame 175   # filtres — angle différent
npx remotion still Promo-9x16 out/verif/t6-prep4.png --frame 265   # hors-ligne
```

Contrôles : capture réelle lisible dans la coque, angle franchement différent entre prep1/prep2, légende sous la safe zone, wordmark en haut.

- [ ] **Step 5: Commit**

```bash
git add src/stations/ src/PromoVideo.tsx
git commit -m "feat(promo-video): stations appel + montage éclair préparer (V12 T6)"
```

---

### Task 7: Stations 3-4 — guider et l'orage (climax)

**Files:**
- Create: `tooling/promo-video/src/stations/StationGuider.tsx`
- Create: `tooling/promo-video/src/stations/StationOrage.tsx`
- Modify: `tooling/promo-video/src/stations/index.tsx` (registre)

**Interfaces:**
- Consumes: `reperes` (tonnerre, pleinCadre), clips `captures/guider.mp4` et `captures/orage.mp4`, `PapierVivant` (`ambiance="voile"`).
- Produces: entrées `guider` et `orage` dans `SCENES`.

- [ ] **Step 1: Écrire `src/stations/StationGuider.tsx`**

```tsx
import { useCurrentFrame, useVideoConfig } from "remotion";
import { PapierVivant } from "../fond/PapierVivant";
import { Ecran } from "../telephone/Ecran";
import { Telephone } from "../telephone/Telephone";
import { ajoute, derive, type Pose } from "../telephone/poses";
import type { StationScene } from "./index";

/** À plat vu de haut : forte bascule X, le puck avance dans l'écran. */
const A_PLAT: Pose = { x: 0, y: 40, echelle: 1.12, rotX: 42, rotY: 0, rotZ: -9 };

export const StationGuider: StationScene = ({ format }) => {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();
  return (
    <>
      <PapierVivant />
      <Telephone
        pose={ajoute(A_PLAT, derive(frame, 0.8))}
        largeur={width * (format === "9x16" ? 0.6 : 0.27)}>
        <Ecran src="captures/guider.mp4" depuisSeconde={0.5} />
      </Telephone>
    </>
  );
};
```

- [ ] **Step 2: Écrire `src/stations/StationOrage.tsx`**

```tsx
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { reperes, type Station } from "../durees";
import { PapierVivant } from "../fond/PapierVivant";
import { Ecran } from "../telephone/Ecran";
import { Telephone } from "../telephone/Telephone";
import { ajoute, derive, melange, type Pose } from "../telephone/poses";
import type { StationScene } from "./index";

/**
 * Le climax et la SEULE plongée dans l'écran : le voile monte, la caméra
 * pousse jusqu'à ce que la capture remplisse le cadre, secousse au
 * tonnerre. En 16:9 l'écran portrait remplit la hauteur, le papier voilé
 * garde les flancs. Timings relatifs aux repères ABSOLUS (station.debut).
 */
const DEPART: Pose = { x: 0, y: 0, echelle: 1, rotX: 5, rotY: -10, rotZ: 2 };

export const StationOrage: StationScene = ({ station, stations, format }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const r = reperes(stations);
  const tonnerre = r.tonnerre - station.debut;
  const pleinCadre = r.pleinCadre - station.debut;
  const largeur = width * (format === "9x16" ? 0.56 : 0.26);
  // Échelle plein cadre : l'écran couvre le cadre (95 % de la largeur de
  // coque = écran ; on vise la dimension limitante du format).
  const echellePlein =
    format === "9x16" ? (width / (largeur * 0.95)) * 1.02 : (height / (largeur * 0.95 * 2.16)) * 1.02;
  const PLEIN: Pose = { x: 0, y: 0, echelle: echellePlein, rotX: 0, rotY: 0, rotZ: 0 };

  const t = interpolate(frame, [tonnerre - 34, pleinCadre], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  // Secousse au tonnerre : décroissance sur ~20 frames, déterministe.
  const depuisTonnerre = frame - tonnerre;
  const force =
    depuisTonnerre >= 0 && depuisTonnerre < 20
      ? (1 - depuisTonnerre / 20) * 14
      : 0;
  const secousse = {
    x: Math.sin(depuisTonnerre * 2.1) * force,
    y: Math.cos(depuisTonnerre * 2.7) * force * 0.7,
    echelle: 1,
    rotX: 0,
    rotY: 0,
    rotZ: Math.sin(depuisTonnerre * 1.7) * force * 0.12,
  };
  const voile = interpolate(frame, [0, tonnerre], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const pose = ajoute(ajoute(melange(DEPART, PLEIN, t), derive(frame, 0.7 * (1 - t))), secousse);
  return (
    <>
      <PapierVivant ambiance="voile" progression={voile} />
      <Telephone pose={pose} largeur={largeur}>
        <Ecran src="captures/orage.mp4" depuisSeconde={0.5} />
      </Telephone>
    </>
  );
};
```

- [ ] **Step 3: Enregistrer dans `src/stations/index.tsx`** (`guider: StationGuider, orage: StationOrage`).

- [ ] **Step 4: Vérifier aux stills — les frames se CALCULENT depuis `durees.ts`, pas de mémoire**

```bash
npx tsc --noEmit
node --experimental-strip-types -e "import('./src/durees.ts').then(d => console.log(d.reperes(d.STATIONS)))"
npx remotion still Promo-9x16 out/verif/t7-guider.png --frame 350
npx remotion still Promo-9x16 out/verif/t7-tonnerre.png --frame 500   # r.tonnerre+2 : secousse
npx remotion still Promo-9x16 out/verif/t7-plein.png --frame 530      # >= r.pleinCadre : écran plein cadre
npx remotion still Promo-16x9 out/verif/t7-plein-16x9.png --frame 530
```

Contrôles : vue plongeante crédible en guider ; à f530 la capture couvre le cadre en 9:16 (aucun bord de coque visible) ; en 16:9 hauteur remplie et flancs voilés ; voile gris progressif avant le tonnerre.

- [ ] **Step 5: Commit**

```bash
git add src/stations/
git commit -m "feat(promo-video): stations guider + orage — la seule plongée, secousse au tonnerre"
```

---

### Task 8: Stations 5-6 — bivouac et CTA

**Files:**
- Create: `tooling/promo-video/src/stations/StationBivouac.tsx`
- Create: `tooling/promo-video/src/stations/StationCta.tsx`
- Modify: `tooling/promo-video/src/stations/index.tsx` (registre complet)

**Interfaces:**
- Consumes: `reperes` (ctaBadge, ctaAction), clips `captures/bivouac.mp4` / `captures/cta.mp4`, `PapierVivant` (`ambiance="soir"`), icônes `src/ui/icones.tsx` si besoin.
- Produces: entrées `bivouac` et `cta` dans `SCENES` — le registre couvre alors les 6 stations, `StationPlaceholder` ne sert plus.

- [ ] **Step 1: Écrire `src/stations/StationBivouac.tsx`**

```tsx
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { PapierVivant } from "../fond/PapierVivant";
import { Ecran } from "../telephone/Ecran";
import { Telephone } from "../telephone/Telephone";
import { ajoute, derive, type Pose } from "../telephone/poses";
import type { StationScene } from "./index";

const SOIR: Pose = { x: -50, y: 10, echelle: 1, rotX: 3, rotY: 16, rotZ: -2 };

/**
 * Sortie de plongée en coupe franche : soir doré, zones réglementaires.
 * Le caveat bivouac est porté par la LÉGENDE (sous-ligne, Task 5) — pas
 * de texte ici : il resterait sous la safe zone basse 9:16.
 */
export const StationBivouac: StationScene = ({ format }) => {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();
  const or = interpolate(frame, [0, 30], [0.4, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <>
      <PapierVivant ambiance="soir" progression={or} />
      <Telephone
        pose={ajoute(SOIR, derive(frame, 1))}
        largeur={width * (format === "9x16" ? 0.52 : 0.24)}>
        <Ecran src="captures/bivouac.mp4" depuisSeconde={0.5} />
      </Telephone>
    </>
  );
};
```

- [ ] **Step 2: Écrire `src/stations/StationCta.tsx`**

```tsx
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { reperes } from "../durees";
import { PapierVivant } from "../fond/PapierVivant";
import { ARCHIVO, FRAUNCES } from "../fontes";
import { Ecran } from "../telephone/Ecran";
import { Telephone } from "../telephone/Telephone";
import { ajoute, derive, melange, type Pose } from "../telephone/poses";
import { CLAIR } from "../theme";
import type { StationScene } from "./index";

const ARRIVEE: Pose = { x: 0, y: -60, echelle: 0.88, rotX: 4, rotY: -14, rotZ: 2 };
const FACE: Pose = { x: 0, y: -80, echelle: 0.8, rotX: 0, rotY: 0, rotZ: 0 };

const MENTIONS =
  "Météo-France AROME & ARPEGE · OpenStreetMap · Plan IGN Géoplateforme · " +
  "Norme DIN 33466 / Vallée de Chamonix — zone pilote · " +
  "Bivouac : réglementation locale à vérifier sur place.";

/** Final : le téléphone se redresse face caméra, badge qui CLAQUE + onde. */
export const StationCta: StationScene = ({ station, stations, format }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const r = reperes(stations);
  const badge = r.ctaBadge - station.debut;
  const action = r.ctaAction - station.debut;
  const vertical = height > width;

  const t = interpolate(frame, [0, 26], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const claque = spring({ frame: frame - badge, fps, config: { damping: 15, stiffness: 150 } });
  const onde = interpolate(frame, [badge, badge + 22], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const montreAction = interpolate(frame, [action, action + 10], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const mentions = interpolate(frame, [action + 8, action + 26], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const tailleMot = width * (vertical ? 0.09 : 0.05);

  return (
    <>
      <PapierVivant />
      <Telephone
        pose={ajoute(melange(ARRIVEE, FACE, t), derive(frame, 0.6))}
        largeur={width * (vertical ? 0.34 : 0.16)}>
        <Ecran src="captures/cta.mp4" depuisSeconde={0.5} />
      </Telephone>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: height * (vertical ? 0.17 : 0.09), textAlign: "center", pointerEvents: "none" }}>
        <div style={{ fontFamily: FRAUNCES, fontWeight: 900, fontSize: tailleMot, color: CLAIR.ink }}>
          En Plein Air
        </div>
        {/* Badge : claque + onde blaze */}
        <div style={{ position: "relative", display: "inline-block", marginTop: tailleMot * 0.35, transform: `scale(${0.6 + 0.4 * claque})`, opacity: claque }}>
          {onde > 0 && onde < 1 ? (
            <div
              style={{
                position: "absolute",
                inset: -tailleMot * 0.3,
                borderRadius: 999,
                border: `3px solid ${CLAIR.blaze}`,
                transform: `scale(${0.7 + onde})`,
                opacity: 0.6 * (1 - onde),
              }}
            />
          ) : null}
          <span
            style={{
              display: "inline-block",
              borderRadius: 999,
              backgroundColor: CLAIR.blaze,
              color: "#fffdf6",
              fontFamily: ARCHIVO,
              fontWeight: 700,
              fontSize: tailleMot * 0.42,
              padding: `${tailleMot * 0.22}px ${tailleMot * 0.55}px`,
            }}>
            Gratuite sur iOS — bientôt sur Android
          </span>
        </div>
        <div style={{ marginTop: tailleMot * 0.4, fontFamily: ARCHIVO, fontWeight: 600, fontSize: tailleMot * 0.38, color: CLAIR.inkSoft, opacity: montreAction }}>
          Téléchargez-la avant votre prochaine rando.
        </div>
        <div style={{ margin: `${tailleMot * 0.5}px auto 0`, maxWidth: width * 0.86, fontFamily: ARCHIVO, fontSize: tailleMot * 0.2, lineHeight: 1.5, color: CLAIR.inkFaint, opacity: mentions }}>
          {MENTIONS}
        </div>
      </div>
    </>
  );
};
```

- [ ] **Step 3: Compléter le registre** (`bivouac: StationBivouac, cta: StationCta`).

- [ ] **Step 4: Vérifier aux stills (frames depuis `reperes`, montage principal ET cut)**

```bash
npx tsc --noEmit && npm test
npx remotion still Promo-9x16 out/verif/t8-bivouac.png --frame 690
npx remotion still Promo-9x16 out/verif/t8-badge.png --frame 815      # r.ctaBadge+5
npx remotion still Promo-9x16 out/verif/t8-final.png --frame 895      # mentions lisibles
npx remotion still Promo-15s-9x16 out/verif/t8-cut-final.png --frame 445
npx remotion still Promo-16x9 out/verif/t8-final-16x9.png --frame 895
```

Contrôles : soir doré + caveat verbatim en bivouac ; au CTA badge/action/mentions verbatim, tout au-dessus de la safe zone basse, dernière frame stable et lisible.

- [ ] **Step 5: Commit**

```bash
git add src/stations/
git commit -m "feat(promo-video): stations bivouac + CTA — soir doré, badge, mentions"
```

---

### Task 9: Mixage V12

**Files:**
- Modify: `tooling/promo-video/scripts/mixage.mjs` (réécriture complète)

**Interfaces:**
- Consumes: `STATIONS`, `STATIONS_15`, `FPS`, `reperes`, `station` de `src/durees.ts` ; `public/audio/musique.mp3` (Mixkit 288, conservée) ; SFX de `public/audio/sfx/`.
- Produces: `public/audio/mix.m4a` (30 s) et `public/audio/mix-15.m4a` (15 s), consommés par les compositions.

- [ ] **Step 1: Réécrire `scripts/mixage.mjs`**

```js
/**
 * Mixage V12 : musique -18 LUFS (Mixkit 288 conservée) + SFX calés sur
 * les repères de durees.ts — thump sur chaque coupe franche, thumps
 * légers sur les micro-coupes, accent doux « 4 000 sentiers »,
 * riser + tonnerre + pluie à l'orage, grillons au soir, claque au badge.
 * Produit UN MIX PAR MONTAGE : mix.m4a et mix-15.m4a.
 * Usage : node --experimental-strip-types scripts/mixage.mjs
 */

import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const racine = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { STATIONS, STATIONS_15, FPS, reperes, station } = await import(
  path.join(racine, "src/durees.ts")
);

const SFX_DIR = path.join(racine, "public/audio/sfx");

/** SFX synthétisés, déterministes (seeds fixes) — recettes héritées V10/V11. */
function genereSfxSynthese() {
  execFileSync("ffmpeg", ["-y", "-i", path.join(SFX_DIR, "whoosh.mp3"), "-af",
    "aresample=48000,asetrate=48000*0.8,aresample=48000,atrim=0:1.05,areverse," +
      "afade=t=in:st=0:d=0.6,afade=t=out:st=0.98:d=0.07",
    path.join(SFX_DIR, "riser.wav")], { stdio: "ignore" });
  execFileSync("ffmpeg", ["-y", "-f", "lavfi", "-i",
    "aevalsrc='0.85*sin(2*PI*(40+70*exp(-8*t))*t)*exp(-2.2*t)+0.4*(2*random(0)-1)*exp(-28*t)':s=48000:d=1.6",
    "-af", "lowpass=f=700,alimiter=limit=0.9",
    path.join(SFX_DIR, "boom.wav")], { stdio: "ignore" });
  execFileSync("ffmpeg", ["-y", "-i", path.join(SFX_DIR, "clic.mp3"), "-af",
    "aresample=48000,asetrate=48000*0.55,aresample=48000," +
      "silenceremove=start_periods=1:start_threshold=-40dB,atrim=0:0.45,volume=1.4",
    path.join(SFX_DIR, "thump.wav")], { stdio: "ignore" });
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
}

function ecrireMix(stations, nomSortie) {
  const totalFrames = stations.reduce((s, c) => s + c.duree, 0);
  const dureeS = totalFrames / FPS;
  const r = reperes(stations);

  const entrees = ["-i", path.join(racine, "public/audio/musique.mp3")];
  const filtres = [
    `[0:a]loudnorm=I=-18:TP=-2:LRA=9,atrim=0:${dureeS.toFixed(2)},` +
      `afade=t=in:st=0:d=0.6,afade=t=out:st=${(dureeS - 1.8).toFixed(2)}:d=1.8[mus]`,
  ];
  const etiquettes = ["[mus]"];

  const sfx = [];
  // Coupes franches : un thump par début de station.
  for (const debutF of r.coupes) {
    sfx.push({ fichier: "thump.wav", debutF, dureeS: 0.45, vol: 0.4, fondu: 0.01 });
  }
  // Micro-coupes du montage éclair (la première EST une coupe : déjà servie).
  for (const debutF of r.microCoupes.slice(1)) {
    sfx.push({ fichier: "thump.wav", debutF, dureeS: 0.45, vol: 0.22, fondu: 0.01 });
  }
  // Accent doux à l'apparition de « 4 000 sentiers ».
  if (r.quatreMille !== null) {
    sfx.push({ fichier: "boom.wav", debutF: r.quatreMille, dureeS: 1.6, vol: 0.3, fondu: 0.01 });
  }
  // Orage : riser → tonnerre (pic du film) → nappe de pluie sous la musique.
  sfx.push({ fichier: "riser.wav", debutF: Math.max(0, r.tonnerre - 31), dureeS: 1.05, vol: 0.45, fondu: 0.08 });
  sfx.push({ fichier: "tonnerre.wav", debutF: r.tonnerre, dureeS: 3.2, vol: 0.55, fondu: 0.01 });
  sfx.push({ fichier: "pluie.wav", debutF: r.pluie, dureeS: 4.5, vol: 0.25, fondu: 0.8 });
  // Soir de bivouac : grillons (montage principal seulement).
  const bivouac = station(stations, "bivouac");
  if (bivouac) {
    sfx.push({ fichier: "grillons.mp3", debutF: bivouac.debut + 10, dureeS: 3.6, vol: 0.25, fondu: 0.8 });
  }
  // CTA : la claque du badge, le clic de l'action.
  sfx.push({ fichier: "thump.wav", debutF: r.ctaBadge, dureeS: 0.45, vol: 0.5, fondu: 0.01 });
  sfx.push({ fichier: "clic.mp3", debutF: r.ctaAction, dureeS: 0.35, vol: 0.3 });

  sfx.forEach((e, i) => {
    entrees.push("-i", path.join(SFX_DIR, e.fichier));
    const delaiMs = Math.round((e.debutF / FPS) * 1000);
    const fondu = e.fondu ?? 0.12;
    filtres.push(
      `[${(entrees.length - 2) / 2}:a]atrim=0:${e.dureeS},` +
        `afade=t=in:st=0:d=${Math.min(fondu, 0.4)},` +
        `afade=t=out:st=${Math.max(0, e.dureeS - fondu).toFixed(2)}:d=${fondu},` +
        `volume=${e.vol},adelay=${delaiMs}|${delaiMs}[sfx${i}]`,
    );
    etiquettes.push(`[sfx${i}]`);
  });

  filtres.push(
    `${etiquettes.join("")}amix=inputs=${etiquettes.length}:normalize=0:duration=first[mix]`,
  );

  const sortie = path.join(racine, "public/audio", nomSortie);
  execFileSync("ffmpeg", ["-y", ...entrees, "-filter_complex", filtres.join(";"),
    "-map", "[mix]", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", sortie],
    { stdio: ["ignore", "inherit", "ignore"] });
  console.log(`Mix écrit : ${sortie} (${dureeS.toFixed(1)} s, ${sfx.length} SFX)`);
}

genereSfxSynthese();
ecrireMix(STATIONS, "mix.m4a");
ecrireMix(STATIONS_15, "mix-15.m4a");
```

- [ ] **Step 2: Générer et mesurer**

```bash
npm run mix
ffprobe -v error -show_entries format=duration -of csv public/audio/mix.m4a     # 30.000000
ffprobe -v error -show_entries format=duration -of csv public/audio/mix-15.m4a  # 15.000000
# Crêtes par fenêtre clé (tonnerre = pic du film, aucune saturation) :
ffmpeg -i public/audio/mix.m4a -af "atrim=start=16.5:end=20,volumedetect" -f null - 2>&1 | grep max_volume
ffmpeg -i public/audio/mix.m4a -af "volumedetect" -f null - 2>&1 | grep max_volume
```

Attendu : durées exactes, `max_volume` global entre -6 et -2 dB, fenêtre tonnerre = pic. Si une fenêtre est muette ou écrasante, ajuster les `vol` et régénérer.

- [ ] **Step 3: Caler les coupes sur le beat (écoute)**

Extraire l'audio en clair (`ffmpeg -i public/audio/mix.m4a out/verif/mix.wav`), vérifier à l'oreille ou au volumedetect que les thumps de coupe ne tombent pas à contretemps flagrant de la musique. Si besoin, décaler UNIFORMÉMENT les durées de stations de ±5 frames maximum dans `durees.ts` en PRÉSERVANT les totaux 900/450 (les tests le garantissent), puis relancer `npm test` et `npm run mix`.

- [ ] **Step 4: Commit**

```bash
git add scripts/mixage.mjs public/audio/mix.m4a public/audio/mix-15.m4a src/durees.ts
git commit -m "feat(promo-video): mixage V12 — coupes, montage éclair, orage, claque CTA"
```

---

### Task 10: Passe transverse 16:9 + cut 15 s

**Files:**
- Modify: `tooling/promo-video/src/stations/*.tsx`, `src/cartons/Legende.tsx` (ajustements de calage UNIQUEMENT — pas de nouvelle feature)

**Interfaces:**
- Consumes: tout l'existant.
- Produces: les 3 compositions propres aux stills de contrôle.

- [ ] **Step 1: Grille de stills systématique**

```bash
# Montage principal 16:9 : une frame représentative par station.
for f in 50 200 350 500 560 700 850 895; do
  npx remotion still Promo-16x9 out/verif/t10-16x9-f$f.png --frame $f
done
# Cut 15 s : appel (45), plongée orage (255 = 90+165), CTA (400), final (445).
for f in 45 168 255 330 400 445; do
  npx remotion still Promo-15s-9x16 out/verif/t10-cut-f$f.png --frame $f
done
```

- [ ] **Step 2: Lire TOUTES les images et corriger**

Points de contrôle : téléphone bien dimensionné en 16:9 (jamais coupé), légendes lisibles et dans les safe zones des deux formats, plein cadre orage correct sur le cut (repères recalculés — `reperes(STATIONS_15)`), wordmark revenu après l'orage sur le cut (la station suivante y est `cta`), dernière frame de chaque montage stable. Corriger les constantes de calage dans les fichiers concernés — aucune restructuration.

- [ ] **Step 3: Vérifier et committer**

```bash
npx tsc --noEmit && npm test
git add -A src/
git commit -m "fix(promo-video): calages 16:9 et cut 15 s aux stills"
```

---

### Task 11: Garde-fous + aperçus — GATE utilisateur

**Files:**
- Create: `tooling/promo-video/out/apercu-9x16.mp4`, `out/apercu-16x9.mp4`, `out/apercu-15s-9x16.mp4` (non commités — `out/` est ignoré)

- [ ] **Step 1: Garde-fous éditoriaux par grep (tous doivent être exacts)**

```bash
cd tooling/promo-video
grep -rn "4 000 sentiers, déjà sur le terrain." src/ | wc -l          # >= 1
grep -rn "Gratuite sur iOS — bientôt sur Android" src/ | wc -l         # >= 1
grep -rn "Téléchargez-la avant votre prochaine rando." src/ | wc -l    # >= 1
grep -rn "dès 19 h · réglementation locale à vérifier" src/ | wc -l    # >= 1
grep -rn "Météo-France AROME & ARPEGE" src/ | wc -l                    # >= 1
grep -rn "zone pilote" src/ | wc -l                                    # >= 1
grep -rnP "[\x{1F300}-\x{1FAFF}\x{2600}-\x{27BF}]" src/ && echo "EMOJI TROUVÉ" || echo "zéro emoji"
grep -rn "pour toujours\|Android 20" src/ && echo "PROMESSE INTERDITE" || echo "ok"
grep -rn "filter:" src/ && echo "FILTER CSS TROUVÉ" || echo "ok"
grep -rn "Math.random\|Date.now" src/ && echo "ALEA NON SEEDÉ" || echo "ok"
```

- [ ] **Step 2: Rendre les 3 aperçus**

```bash
npx remotion render Promo-9x16 out/apercu-9x16.mp4 --codec h264 --scale 0.5 --crf 23
npx remotion render Promo-16x9 out/apercu-16x9.mp4 --codec h264 --scale 0.5 --crf 23
npx remotion render Promo-15s-9x16 out/apercu-15s-9x16.mp4 --codec h264 --scale 0.5 --crf 23
```

- [ ] **Step 3: Auto-contrôle avant remise**

`ffprobe` les durées (30,0 s / 30,0 s / 15,0 s), extraire première et dernière frame de chaque aperçu et les lire (frame 0 brandée wordmark, dernière frame stable), signaler toute réserve détectée.

- [ ] **Step 4: GATE — STOP OBLIGATOIRE**

Livrer les 3 chemins d'aperçus à l'utilisateur et ATTENDRE son feu vert explicite. **Aucun rendu final, aucun commit de plus, aucun push tant qu'il n'a pas validé.** S'il demande des retouches : les faire, relancer `npm run mix` si les durées ont bougé, re-rendre les aperçus, re-passer par ce gate.

---

### Task 12: Rendus finaux + documentation (UNIQUEMENT après le feu vert)

**Files:**
- Create: `out/promo-9x16.mp4`, `out/promo-16x9.mp4`, `out/promo-15s-9x16.mp4` (non commités)
- Modify: `CLAUDE.md` (section « Vidéo promo »)
- Modify: mémoire persistante `promo-video-workflow.md`

- [ ] **Step 1: Rendus finaux**

```bash
npm run render:9x16 && npm run render:16x9 && npm run render:15s
```

`ffprobe` les 3 fichiers (durées, résolutions 1080×1920 / 1920×1080 / 1080×1920).

- [ ] **Step 2: Mettre à jour `CLAUDE.md` § « Vidéo promo »**

Réécrire la section : V12 « Une rando, six stations » (30 s + cut 15 s, 9:16 + 16:9), captures réelles simulateur dans `public/captures/` (commitées, tournage via `captures/tournage.sh` + flows Maestro dédiés, API de prod), iPhone 3D CSS (`src/telephone/`), fond papier vivant (`src/fond/`), stations (`src/stations/`), `durees.ts` source unique (STATIONS + `reperes()`), `npm run mix` après tout changement de durées, `npm test` (node:test), gate aperçus avant rendus finaux. Supprimer les références V9 (Panneaux, PhoneGuidage, duo de randonneurs, `npm run vo`).

- [ ] **Step 3: Mettre à jour la mémoire `promo-video-workflow.md`**

V12 livrée : le pivot captures réelles (fin de la règle « jamais de coque/capture »), ce qui a été validé au gate, les pièges de tournage rencontrés (simulateur, Maestro, météo), et le rappel des invariants (sans voix, musique 288, aperçus avant finals).

- [ ] **Step 4: Commit final**

```bash
git add CLAUDE.md
git commit -m "docs: CLAUDE.md — vidéo promo V12 (captures réelles, six stations)"
```

Ne PAS pousser ni fusionner : la branche `promo-video-v12` reste locale jusqu'à instruction contraire de l'utilisateur.
