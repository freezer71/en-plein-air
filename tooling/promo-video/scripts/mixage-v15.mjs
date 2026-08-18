/**
 * Mixage V15 « La nuit gagnée » (39 s) : musique loudnorm -18 calée pour que
 * son pic énergique (~42,8 s, mesuré à l'ebur128 pour l'extrait V14) tombe
 * sur l'acte III (le ciel tourne → l'alerte), + SFX déterministes dérivés
 * des débuts de plans de PLANS_V15 (source unique src/durees.ts).
 * Usage : node scripts/mixage-v15.mjs   (SFX de public/audio/sfx/ requis)
 */

import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FPS, PLANS_V15, POV_V15 } from "../src/durees.ts";

const racine = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SFX_DIR = path.join(racine, "public/audio/sfx");

const s = (id) => {
  const p = PLANS_V15.find((x) => x.id === id);
  if (!p) throw new Error(`Plan inconnu : ${id}`);
  return p.debut / FPS;
};
const DUREE_S = PLANS_V15.reduce((t, p) => t + p.duree, 0) / FPS;

// Le pic musical (42,8 s dans la piste) doit tomber sur cielTourne (15,5 s).
const MUSIQUE_DEBUT_S = 42.8 - s("cielTourne") - 1.5;

const entrees = ["-i", path.join(racine, "public/audio/musique.mp3")];
const filtres = [
  `[0:a]loudnorm=I=-18:TP=-2:LRA=9,atrim=${MUSIQUE_DEBUT_S}:${MUSIQUE_DEBUT_S + DUREE_S},` +
    `asetpts=PTS-STARTPTS,afade=t=in:st=0:d=2.2,afade=t=out:st=${(DUREE_S - 2.4).toFixed(2)}:d=2.4[mus]`,
];
const etiquettes = ["[mus]"];

const sfx = [
  // Acte I — l'aube et la forêt.
  { fichier: "oiseaux.mp3", debutS: 0.0, dureeS: 5.5, vol: 0.3, fondu: 1.2 },
  { fichier: "pas.mp3", debutS: s("foretMatin") + 0.4, dureeS: 4.5, vol: 0.12, fondu: 0.8 },
  { fichier: "clic.mp3", debutS: s("planNuit") + POV_V15 / FPS, dureeS: 0.5, vol: 0.22, fondu: 0.05 },
  { fichier: "thump.wav", debutS: s("planNuit"), dureeS: 0.45, vol: 0.18, fondu: 0.01 },
  // Acte II — l'air s'ouvre puis se charge.
  { fichier: "whoosh.mp3", debutS: s("revelation") - 0.1, dureeS: 0.9, vol: 0.2, fondu: 0.15 },
  { fichier: "vent.mp3", debutS: s("crete"), dureeS: s("decision") - s("crete") + 3.0, vol: 0.3, fondu: 1.5 },
  // Acte III — la menace, l'alerte, la décision.
  { fichier: "thump.wav", debutS: s("cielTourne"), dureeS: 0.45, vol: 0.24, fondu: 0.01 },
  { fichier: "riser.wav", debutS: s("meteo") - 0.9, dureeS: 0.95, vol: 0.4, fondu: 0.08 },
  { fichier: "tonnerre.wav", debutS: s("meteo"), dureeS: 3.0, vol: 0.5, fondu: 0.01 },
  { fichier: "clic.mp3", debutS: s("meteo") + POV_V15 / FPS, dureeS: 0.5, vol: 0.2, fondu: 0.05 },
  { fichier: "thump.wav", debutS: s("decision"), dureeS: 0.45, vol: 0.2, fondu: 0.01 },
  // Acte IV — la nuit gagnée, le réveil, le CTA.
  { fichier: "thump.wav", debutS: s("nuit"), dureeS: 0.45, vol: 0.24, fondu: 0.01 },
  { fichier: "grillons.mp3", debutS: s("nuit"), dureeS: s("reveil") - s("nuit") + 1.5, vol: 0.26, fondu: 1.0 },
  { fichier: "pluie.wav", debutS: s("nuit"), dureeS: s("reveil") - s("nuit"), vol: 0.08, fondu: 1.0 },
  { fichier: "tonnerre.wav", debutS: s("nuit") + 1.2, dureeS: 2.6, vol: 0.22, fondu: 0.5 },
  { fichier: "oiseaux.mp3", debutS: s("reveil"), dureeS: s("cta") - s("reveil"), vol: 0.26, fondu: 0.9 },
  { fichier: "thump.wav", debutS: s("cta") + 30 / FPS, dureeS: 0.45, vol: 0.3, fondu: 0.01 },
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

const sortie = path.join(racine, "public/audio/mix-v15.m4a");
execFileSync("ffmpeg", ["-y", ...entrees, "-filter_complex", filtres.join(";"),
  "-map", "[mix]", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", sortie],
  { stdio: ["ignore", "inherit", "ignore"] });
console.log(
  `Mix V15 écrit : ${sortie} (${DUREE_S} s, musique dès ${MUSIQUE_DEBUT_S.toFixed(1)} s, ${sfx.length} SFX)`,
);
