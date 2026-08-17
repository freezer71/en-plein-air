/**
 * Mixage V13 : musique -18 LUFS (Mixkit 282, énergique) + SFX calés sur les
 * repères de durees.ts — oiseaux de forêt à l'ouverture, thump sur chaque
 * coupe franche, thumps légers sur les micro-coupes, accent doux
 * « 4 000 sentiers », pas de marche sur la montée, riser + tonnerre + pluie
 * à la météo, claque au badge. Produit UN MIX PAR MONTAGE : mix.m4a et
 * mix-15.m4a.
 * Usage : node --experimental-strip-types scripts/mixage.mjs
 */

import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const racine = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { PLANS, PLANS_15, FPS, reperes, plan } = await import(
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

function ecrireMix(plans, nomSortie) {
  const totalFrames = plans.reduce((s, c) => s + c.duree, 0);
  const dureeS = totalFrames / FPS;
  const r = reperes(plans);

  const entrees = ["-i", path.join(racine, "public/audio/musique.mp3")];
  const filtres = [
    `[0:a]loudnorm=I=-18:TP=-2:LRA=9,atrim=0:${dureeS.toFixed(2)},` +
      `afade=t=in:st=0:d=0.6,afade=t=out:st=${(dureeS - 1.8).toFixed(2)}:d=1.8[mus]`,
  ];
  const etiquettes = ["[mus]"];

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
ecrireMix(PLANS, "mix.m4a");
ecrireMix(PLANS_15, "mix-15.m4a");
