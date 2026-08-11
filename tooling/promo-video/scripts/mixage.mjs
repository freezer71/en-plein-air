/**
 * Mixage des bandes son — musique + SFX (+ VO si réactivée) :
 *  1. musique normalisée -18 LUFS (discrète : le montage parle), fades ;
 *  2. SFX sur quatre registres : ambiances nature (oiseaux, vent,
 *     grillons), interface (pings, clics), impacts de montage (whoosh sur
 *     les cartons et les whips) et PLONGÉES blaze (whoosh doux sur chaque
 *     coupe traversée) — timings dérivés de durees.ts ;
 *  3. si VO_ACTIVE : ducking et clips VO comme avant (montage principal).
 *
 * Produit UN MIX PAR MONTAGE : mix.m4a (principal) et mix-15.m4a (cut 15 s).
 *
 * Usage : node --experimental-strip-types scripts/mixage.mjs
 */

import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const racine = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { CHAPITRES, CHAPITRES_15, FENETRES_VO, FPS, VO_ACTIVE, beatsAube } = await import(
  path.join(racine, "src/durees.ts")
);
const { VO } = await import(path.join(racine, "src/vo.ts"));

const BASE = 0.16;
const DUCK = 0.055;
const MARGE_AVANT = 0.15;
const MARGE_APRES = 0.25;

const SFX_DIR = path.join(racine, "public/audio/sfx");

/**
 * SFX dérivés du HOOK (régénérés à chaque mix, déterministes) :
 *  - riser : le whoosh Mixkit inversé et pitché grave — tension montante
 *    sous la plongée d'ouverture ;
 *  - boom : sub-drop synthétisé (sinus glissant + transitoire de bruit) —
 *    la détonation du lever de soleil ;
 *  - thump : le clic UI pitché grave — l'impact sourd des mots du titre.
 */
function genereSfxHook() {
  execFileSync(
    "ffmpeg",
    ["-y", "-i", path.join(SFX_DIR, "whoosh.mp3"), "-af",
      "aresample=48000,asetrate=48000*0.8,aresample=48000,atrim=0:1.05,areverse," +
        "afade=t=in:st=0:d=0.6,afade=t=out:st=0.98:d=0.07",
      path.join(SFX_DIR, "riser.wav")],
    { stdio: "ignore" },
  );
  execFileSync(
    "ffmpeg",
    ["-y", "-f", "lavfi", "-i",
      "aevalsrc='0.85*sin(2*PI*(40+70*exp(-8*t))*t)*exp(-2.2*t)+0.4*(2*random(0)-1)*exp(-28*t)':s=48000:d=1.6",
      "-af", "lowpass=f=700,alimiter=limit=0.9",
      path.join(SFX_DIR, "boom.wav")],
    { stdio: "ignore" },
  );
  // silenceremove : le silence d'attaque du clic, étiré par le pitch grave,
  // décalait le transitoire de ~8 frames — on le coupe pour frapper à 0.
  execFileSync(
    "ffmpeg",
    ["-y", "-i", path.join(SFX_DIR, "clic.mp3"), "-af",
      "aresample=48000,asetrate=48000*0.55,aresample=48000," +
        "silenceremove=start_periods=1:start_threshold=-40dB,atrim=0:0.45,volume=1.4",
      path.join(SFX_DIR, "thump.wav")],
    { stdio: "ignore" },
  );
}

/** Construit et écrit le mix d'un montage donné. */
function ecrireMix(chapitres, nomSortie, { vo = false } = {}) {
  const chapitreDe = (id) => chapitres.find((c) => c.id === id) ?? null;
  const totalFrames = chapitres.reduce((somme, c) => somme + c.duree, 0);
  const dureeS = totalFrames / FPS;

  const entrees = ["-i", path.join(racine, "public/audio/musique.mp3")];
  const filtres = [];
  const etiquettes = ["[mus]"];

  if (vo && FENETRES_VO.length) {
    // Musique -18 LUFS duckée sous chaque fenêtre VO.
    const conditions = FENETRES_VO.map(
      (f) =>
        `between(t,${(f.debutS - MARGE_AVANT).toFixed(2)},${(f.finS + MARGE_APRES).toFixed(2)})`,
    ).join("+");
    filtres.push(
      `[0:a]loudnorm=I=-18:TP=-2:LRA=11,atrim=0:${dureeS.toFixed(2)},` +
        `afade=t=out:st=${(dureeS - 1.5).toFixed(2)}:d=1.5,` +
        `volume='if(gt(${conditions},0),${DUCK},${BASE})':eval=frame[mus]`,
    );
    FENETRES_VO.forEach((f, i) => {
      const clip = VO[f.slug];
      if (!clip) throw new Error(`Clip absent : ${f.slug}`);
      entrees.push("-i", path.join(racine, "public", clip.fichier));
      const delaiMs = Math.round(f.debutS * 1000);
      filtres.push(`[${i + 1}:a]adelay=${delaiMs}|${delaiMs}[vo${i}]`);
      etiquettes.push(`[vo${i}]`);
    });
  } else {
    // SANS VOIX : musique présente mais discrète (-18 LUFS) — les SFX et le
    // texte écran portent le montage. Si le montage ouvre sur l'aube, la
    // musique RETIENT son entrée jusqu'au boom du lever : air de nuit +
    // titre + riser avant, la musique éclot avec le soleil.
    const premier = chapitres[0];
    const entreeMus =
      premier?.id === "aube"
        ? `afade=t=in:st=${((beatsAube(premier.duree).lever - 1) / FPS).toFixed(2)}:d=0.7`
        : "afade=t=in:st=0:d=0.6";
    filtres.push(
      `[0:a]loudnorm=I=-18:TP=-2:LRA=9,atrim=0:${dureeS.toFixed(2)},` +
        `${entreeMus},afade=t=out:st=${(dureeS - 1.8).toFixed(2)}:d=1.8[mus]`,
    );
  }

  // ── SFX : événements calés sur le montage (chapitres présents seulement).
  const aube = chapitreDe("aube");
  const guidage = chapitreDe("guidage");
  const horsligne = chapitreDe("horsligne");
  const meteo = chapitreDe("meteo");
  const crepuscule = chapitreDe("crepuscule");
  const bivouac = chapitreDe("bivouac");
  const bonus = chapitreDe("bonus");
  const payoff = chapitreDe("payoff");

  const sfx = [];
  // HOOK sonore : air de nuit dès la frame 0 → un thump sourd par mot du
  // titre → riser qui monte vers le LEVER → boom pile sous le flash, oiseaux
  // dispersés juste après — la musique n'entre qu'à ce moment-là (voir
  // l'entrée retenue plus haut). Beats partagés avec S1Aube via beatsAube.
  if (aube) {
    const { mots, lever } = beatsAube(aube.duree);
    const vols = [0.5, 0.42, 0.55];
    sfx.push({ fichier: "vent.mp3", debutF: aube.debut, dureeS: 2.2, vol: 0.2, fondu: 0.6 });
    mots.forEach((m, i) =>
      sfx.push({ fichier: "thump.wav", debutF: aube.debut + m, dureeS: 0.45, vol: vols[i], fondu: 0.01 }),
    );
    sfx.push({
      fichier: "riser.wav",
      debutF: aube.debut + Math.max(0, lever - 31),
      dureeS: 1.05,
      vol: 0.45,
      fondu: 0.08,
    });
    sfx.push({ fichier: "boom.wav", debutF: aube.debut + lever - 1, dureeS: 1.6, vol: 0.62, fondu: 0.01 });
    sfx.push({ fichier: "oiseaux.mp3", debutF: aube.debut + lever + 3, dureeS: 3.2, vol: 0.4, fondu: 0.3 });
  }
  // Nature : oiseaux paisibles au payoff, vent sur le crépuscule, grillons
  // sous tout le bivouac.
  if (payoff)
    sfx.push({ fichier: "oiseaux.mp3", debutF: payoff.debut + 6, dureeS: 2.6, vol: 0.22, fondu: 0.8 });
  if (crepuscule)
    sfx.push({ fichier: "vent.mp3", debutF: crepuscule.debut, dureeS: 2.6, vol: 0.28, fondu: 0.7 });
  if (bivouac)
    sfx.push({ fichier: "grillons.mp3", debutF: bivouac.debut + 6, dureeS: 4.2, vol: 0.3, fondu: 0.9 });
  // Impacts : whoosh à CHAQUE carton encre (coupe franche).
  for (const id of ["int1", "int2", "int3", "int4"]) {
    const c = chapitreDe(id);
    if (c)
      sfx.push({ fichier: "whoosh.mp3", debutF: c.debut - 3, dureeS: 1.1, vol: 0.34, fondu: 0.25 });
  }
  // PLONGÉES blaze : whoosh doux sur chaque coupe traversée par une plongée
  // qui n'a pas déjà son whoosh de carton.
  for (const id of ["guidage", "horsligne", "meteo", "crepuscule", "payoff", "cta"]) {
    const c = chapitreDe(id);
    if (c)
      sfx.push({
        fichier: "whoosh.mp3",
        debutF: Math.max(0, c.debut - 3),
        dureeS: 0.9,
        vol: 0.22,
        fondu: 0.25,
      });
  }
  // Whips du chapitre bonus.
  if (bonus) {
    const tiers = Math.floor((bonus.duree - 16) / 3);
    sfx.push({ fichier: "whoosh.mp3", debutF: bonus.debut + tiers, dureeS: 0.9, vol: 0.3, fondu: 0.2 });
    sfx.push({ fichier: "whoosh.mp3", debutF: bonus.debut + tiers * 2 + 8, dureeS: 0.9, vol: 0.3, fondu: 0.2 });
    // Ticks des coches tamponnées de la checklist.
    sfx.push({ fichier: "clic.mp3", debutF: bonus.debut + tiers + 24, dureeS: 0.35, vol: 0.38 });
    sfx.push({ fichier: "clic.mp3", debutF: bonus.debut + tiers + 33, dureeS: 0.35, vol: 0.3 });
  }
  // UI : ping sur l'alerte hors-tracé (t2 = duree-30 du guidage), clic sec
  // sur la COUPURE réseau (f30 — la bannière claque), ping doux sur
  // l'allumage météo (f62), clic feutré quand la fiche bivouac se pose.
  if (guidage)
    sfx.push({ fichier: "ping.mp3", debutF: guidage.debut + guidage.duree - 28, dureeS: 0.7, vol: 0.4 });
  if (horsligne)
    sfx.push({ fichier: "clic.mp3", debutF: horsligne.debut + 30, dureeS: 0.35, vol: 0.45 });
  if (meteo)
    sfx.push({ fichier: "ping.mp3", debutF: meteo.debut + 63, dureeS: 0.7, vol: 0.36 });
  if (bivouac)
    sfx.push({ fichier: "clic.mp3", debutF: bivouac.debut + 66, dureeS: 0.35, vol: 0.28 });

  sfx.forEach((e, i) => {
    entrees.push("-i", path.join(racine, "public/audio/sfx", e.fichier));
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
  execFileSync(
    "ffmpeg",
    [
      "-y",
      ...entrees,
      "-filter_complex",
      filtres.join(";"),
      "-map",
      "[mix]",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-ar",
      "48000",
      sortie,
    ],
    { stdio: ["ignore", "inherit", "ignore"] },
  );
  console.log(`✓ Mix écrit : ${sortie} (${dureeS.toFixed(1)} s, ${sfx.length} SFX)`);
}

genereSfxHook();
ecrireMix(CHAPITRES, "mix.m4a", { vo: VO_ACTIVE });
ecrireMix(CHAPITRES_15, "mix-15.m4a");
