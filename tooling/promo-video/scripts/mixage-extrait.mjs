/**
 * Mixage de l'EXTRAIT V14 (gate « preuve 10 s ») : fenêtre la plus énergique
 * de la musique (42,8 s → 52,8 s, mesurée à l'ebur128) + riser → tonnerre à la
 * coupe sur l'alerte réelle, nappe de pluie sous l'UI, thumps aux coupes,
 * grillons au couchant. Réutilise les SFX déterministes générés par
 * scripts/mixage.mjs (les lancer avant si public/audio/sfx/ est vide).
 * Usage : node scripts/mixage-extrait.mjs
 */

import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const racine = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SFX_DIR = path.join(racine, "public/audio/sfx");

const DUREE_S = 10.0;
const MUSIQUE_DEBUT_S = 42.8;

const entrees = ["-i", path.join(racine, "public/audio/musique.mp3")];
const filtres = [
  `[0:a]loudnorm=I=-18:TP=-2:LRA=9,atrim=${MUSIQUE_DEBUT_S}:${MUSIQUE_DEBUT_S + DUREE_S},` +
    `asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.15,afade=t=out:st=8.2:d=1.8[mus]`,
];
const etiquettes = ["[mus]"];

// Timings en secondes, calés sur ExtraitV14.tsx : coupes à 2,5 / 4,3 / 6,0 / 8,0 s.
const sfx = [
  { fichier: "riser.wav", debutS: 1.45, dureeS: 1.05, vol: 0.45, fondu: 0.08 },
  { fichier: "tonnerre.wav", debutS: 2.5, dureeS: 3.2, vol: 0.6, fondu: 0.01 },
  { fichier: "pluie.wav", debutS: 2.8, dureeS: 3.0, vol: 0.22, fondu: 0.7 },
  { fichier: "thump.wav", debutS: 4.3, dureeS: 0.45, vol: 0.28, fondu: 0.01 },
  { fichier: "thump.wav", debutS: 6.0, dureeS: 0.45, vol: 0.4, fondu: 0.01 },
  { fichier: "thump.wav", debutS: 8.0, dureeS: 0.45, vol: 0.22, fondu: 0.01 },
  { fichier: "grillons.mp3", debutS: 8.0, dureeS: 2.0, vol: 0.2, fondu: 0.6 },
];

sfx.forEach((e, i) => {
  entrees.push("-i", path.join(SFX_DIR, e.fichier));
  const delaiMs = Math.round(e.debutS * 1000);
  filtres.push(
    `[${(entrees.length - 2) / 2}:a]atrim=0:${e.dureeS},` +
      `afade=t=in:st=0:d=${Math.min(e.fondu, 0.4)},` +
      `afade=t=out:st=${Math.max(0, e.dureeS - e.fondu).toFixed(2)}:d=${e.fondu},` +
      `volume=${e.vol},adelay=${delaiMs}|${delaiMs}[sfx${i}]`,
  );
  etiquettes.push(`[sfx${i}]`);
});

filtres.push(
  `${etiquettes.join("")}amix=inputs=${etiquettes.length}:normalize=0:duration=first[mix]`,
);

const sortie = path.join(racine, "public/audio/extrait-v14.m4a");
execFileSync("ffmpeg", ["-y", ...entrees, "-filter_complex", filtres.join(";"),
  "-map", "[mix]", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", sortie],
  { stdio: ["ignore", "inherit", "ignore"] });
console.log(`Mix extrait écrit : ${sortie} (${DUREE_S} s, ${sfx.length} SFX)`);
