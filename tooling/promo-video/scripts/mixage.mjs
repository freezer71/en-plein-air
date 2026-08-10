/**
 * Mixage de la bande son — musique + SFX (+ VO si réactivée) :
 *  1. musique normalisée -18 LUFS (discrète : le montage parle), fades ;
 *  2. SFX sur trois registres : ambiances nature (oiseaux à l'aube,
 *     grillons la nuit), interface (pings, tick), impacts de montage
 *     (whoosh sur les cartons et les whips) — timings dérivés de durees.ts ;
 *  3. si VO_ACTIVE : ducking et clips VO comme avant.
 *
 * Usage : node --experimental-strip-types scripts/mixage.mjs
 */

import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const racine = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { CHAPITRES, FENETRES_VO, TOTAL_FRAMES, FPS, VO_ACTIVE } = await import(
  path.join(racine, "src/durees.ts")
);
const { VO } = await import(path.join(racine, "src/vo.ts"));

/** Frame absolue de début d'un chapitre. */
function debutDe(id) {
  const c = CHAPITRES.find((ch) => ch.id === id);
  if (!c) throw new Error(`Chapitre inconnu : ${id}`);
  return c;
}

const dureeS = TOTAL_FRAMES / FPS;
const BASE = 0.16;
const DUCK = 0.055;
const MARGE_AVANT = 0.15;
const MARGE_APRES = 0.25;

const entrees = ["-i", path.join(racine, "public/audio/musique.mp3")];
const filtres = [];
const etiquettes = ["[mus]"];

if (VO_ACTIVE && FENETRES_VO.length) {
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
  // texte écran portent le montage.
  filtres.push(
    `[0:a]loudnorm=I=-18:TP=-2:LRA=9,atrim=0:${dureeS.toFixed(2)},` +
      `afade=t=in:st=0:d=0.6,afade=t=out:st=${(dureeS - 1.8).toFixed(2)}:d=1.8[mus]`,
  );
}

// ── SFX : événements calés sur le montage. ───────────────────────────────
const aube = debutDe("aube");
const guidage = debutDe("guidage");
const horsligne = debutDe("horsligne");
const meteo = debutDe("meteo");
const crepuscule = debutDe("crepuscule");
const bivouac = debutDe("bivouac");
const bonus = debutDe("bonus");
const tiers = Math.floor((bonus.duree - 16) / 3);

const sfx = [];
// Nature : oiseaux sur l'aube (dès le lever), vent sur le crépuscule,
// grillons sous tout le bivouac.
sfx.push({ fichier: "oiseaux.mp3", debutF: aube.debut + 26, dureeS: 3.4, vol: 0.32, fondu: 0.8 });
sfx.push({ fichier: "vent.mp3", debutF: crepuscule.debut, dureeS: 2.6, vol: 0.28, fondu: 0.7 });
sfx.push({ fichier: "grillons.mp3", debutF: bivouac.debut + 6, dureeS: 4.2, vol: 0.3, fondu: 0.9 });
// Impacts : whoosh à CHAQUE carton encre (coupe franche).
for (const id of ["int1", "int2", "int3", "int4"]) {
  sfx.push({ fichier: "whoosh.mp3", debutF: debutDe(id).debut - 3, dureeS: 1.1, vol: 0.34, fondu: 0.25 });
}
// Whips du chapitre bonus.
sfx.push({ fichier: "whoosh.mp3", debutF: bonus.debut + tiers, dureeS: 0.9, vol: 0.3, fondu: 0.2 });
sfx.push({ fichier: "whoosh.mp3", debutF: bonus.debut + tiers * 2 + 8, dureeS: 0.9, vol: 0.3, fondu: 0.2 });
// UI : ping sur l'alerte hors-tracé (t2 = duree-30 du guidage), ping doux
// sur l'allumage météo (f62), tick sur la première coche checklist.
sfx.push({ fichier: "ping.mp3", debutF: guidage.debut + guidage.duree - 28, dureeS: 0.7, vol: 0.4 });
sfx.push({ fichier: "clic.mp3", debutF: horsligne.debut + 16, dureeS: 0.35, vol: 0.4 });
sfx.push({ fichier: "ping.mp3", debutF: meteo.debut + 63, dureeS: 0.7, vol: 0.36 });
sfx.push({ fichier: "clic.mp3", debutF: bonus.debut + tiers + 24, dureeS: 0.35, vol: 0.38 });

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

const sortie = path.join(racine, "public/audio/mix.m4a");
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
console.log(`✓ Mix écrit : ${sortie} (${dureeS.toFixed(1)} s, ${FENETRES_VO.length} clips VO)`);
