/**
 * Génération de la voix off — TTS Voxtral (Mistral), voix Marie - Happy.
 *
 * Pour chaque ligne de src/vo-script.ts :
 *  1. POST /v1/audio/speech → mp3 brut ;
 *  2. coupe du silence de FIN uniquement (areverse + silenceremove — le
 *     silenceremove direct amputerait au premier silence interne) ;
 *  3. loudnorm -16 LUFS, resample 48 kHz mono → wav final ;
 *  4. mesure ffprobe → réécrit src/vo.ts avec les durées réelles.
 *
 * Usage : node scripts/genere-vo.mjs [slug…]   (sans argument : tout)
 * Voxtral varie fortement d'une prise à l'autre : relancer un slug régénère
 * son clip ET re-mesure tout le fichier vo.ts.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const racine = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { SCRIPT_VO } = await import(path.join(racine, "src/vo-script.ts"));

const CLE = fs
  .readFileSync(path.join(os.homedir(), ".config/mistral/api_key"), "utf8")
  .trim();

const MODELE = "voxtral-mini-tts-2603";
// Marie - Excited (battle du 10 août 2026 : vibrante, colle au montage dynamique).
const VOIX = "2f62b1af-aea3-4079-9d10-7ca665ee7243";
const FPS = 30;

const dirBrut = path.join(racine, "public/audio/vo/brut");
const dirFinal = path.join(racine, "public/audio/vo");
fs.mkdirSync(dirBrut, { recursive: true });

const cibles = process.argv.slice(2);

async function genere(ligne) {
  console.log(`→ TTS ${ligne.slug} : « ${ligne.texte} »`);
  const reponse = await fetch("https://api.mistral.ai/v1/audio/speech", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${CLE}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: MODELE,
      voice_id: VOIX,
      input: ligne.texte,
      response_format: "mp3",
    }),
  });
  if (!reponse.ok) {
    throw new Error(`TTS ${ligne.slug} : HTTP ${reponse.status} — ${await reponse.text()}`);
  }
  // La réponse peut être du JSON {audio_data: base64} ou le flux binaire.
  const type = reponse.headers.get("content-type") ?? "";
  const brut = path.join(dirBrut, `${ligne.slug}.mp3`);
  if (type.includes("json")) {
    const corps = await reponse.json();
    fs.writeFileSync(brut, Buffer.from(corps.audio_data, "base64"));
  } else {
    fs.writeFileSync(brut, Buffer.from(await reponse.arrayBuffer()));
  }

  // Trim de FIN seul + loudnorm -16 + 48 kHz mono.
  const final = path.join(dirFinal, `${ligne.slug}.wav`);
  execFileSync("ffmpeg", [
    "-y",
    "-i",
    brut,
    "-af",
    "areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.15,areverse," +
      "loudnorm=I=-16:TP=-1.5:LRA=11",
    "-ar",
    "48000",
    "-ac",
    "1",
    final,
  ]);
}

function mesure(slug) {
  const sortie = execFileSync("ffprobe", [
    "-v",
    "quiet",
    "-show_entries",
    "format=duration",
    "-of",
    "csv=p=0",
    path.join(dirFinal, `${slug}.wav`),
  ]);
  return parseFloat(sortie.toString().trim());
}

for (const ligne of SCRIPT_VO) {
  if (cibles.length && !cibles.includes(ligne.slug)) continue;
  await genere(ligne);
}

// Re-mesure TOUT (les clips non régénérés gardent leur wav existant).
const lignes = SCRIPT_VO.map((l) => {
  const durS = mesure(l.slug);
  const durF = Math.ceil(durS * FPS);
  console.log(`  ${l.slug} : ${durS.toFixed(2)} s (${durF} frames)`);
  return `  "${l.slug}": { fichier: "audio/vo/${l.slug}.wav", durS: ${durS.toFixed(2)}, durF: ${durF} },`;
}).join("\n");

fs.writeFileSync(
  path.join(racine, "src/vo.ts"),
  `/**
 * Durées mesurées des clips de voix off — GÉNÉRÉ par scripts/genere-vo.mjs,
 * NE PAS ÉDITER À LA MAIN. Régénérer : \`npm run vo\` (ou avec des slugs).
 */

export interface ClipVo {
  fichier: string;
  durS: number;
  durF: number;
}

/** Les clips ont-ils été générés et mesurés ? */
export const VO_MESUREE = true;

export const VO: Record<string, ClipVo> = {
${lignes}
};
`,
);
console.log("✓ src/vo.ts réécrit avec les durées mesurées.");
