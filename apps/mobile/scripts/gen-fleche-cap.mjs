#!/usr/bin/env node
/**
 * Génère le pointeur de position orienté (« puck » avec flèche de cap) :
 * disque vert sapin bordé blanc, flèche blanche vers le nord (rotation 0),
 * reproduisant visuellement `apps/mobile/src/components/user-puck.tsx`.
 * Destiné à une tâche ultérieure qui le branchera en image de style MapLibre
 * (symbol layer, icon-rotate) sur la carte Explorer.
 *
 * Usage (depuis apps/mobile/), régénération manuelle uniquement :
 *   node scripts/gen-fleche-cap.mjs
 *
 * Écrit assets/images/fleche-cap.png (28×28), fleche-cap@2x.png (56×56) et
 * fleche-cap@3x.png (84×84) — à committer.
 *
 * Rasterisation : Brave headless (`--screenshot`), même pattern que
 * gen-store-frames.mjs. Vérifié : avec `--default-background-color=00000000`,
 * Brave headless produit une vraie transparence (alpha 0 aux coins) même sur
 * une fenêtre de la taille exacte de l'image (28×28 testé) — le repli
 * PNG-écrit-à-la-main de gen_contours.py (zlib de la stdlib) ne s'est donc pas
 * avéré nécessaire : le disque et la flèche sont de simples aplats CSS/SVG,
 * sans dégradé ni texture.
 *
 * La flèche vient du registre partagé `@epa/core` (icône `navigation`), pas
 * d'un chemin recopié ici : import relatif du fichier source TS, que Node
 * (≥ 24, cf. engines racine) exécute nativement par type stripping. Si cet
 * import échoue (Node < 24 sans le stripping activé par défaut), on se
 * relance une fois avec `--experimental-strip-types` avant d'abandonner.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const BRAVE = '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';

const scriptPath = fileURLToPath(import.meta.url);
const scriptDir = dirname(scriptPath);
const repoRoot = resolve(scriptDir, '../../..');
const outDir = resolve(scriptDir, '../assets/images');
const iconsPath = join(repoRoot, 'packages/core/src/icons/index.ts');

// Couleurs et cotes reprises telles quelles des styles `puck` de
// user-puck.tsx (thème clair — le PNG n'a pas de variante sombre).
const DISQUE = '#1e3a2b';
const LISERE = '#ffffff';
const DIAMETRE_1X = 28;
const BORDURE_1X = 2.5;
const FLECHE_1X = 14;

async function chargerRegistreIcones() {
  try {
    return await import(pathToFileURL(iconsPath).href);
  } catch (erreur) {
    if (process.env.EPA_FLECHE_CAP_RELANCE) {
      throw erreur; // déjà relancé avec le flag : on n'insiste pas davantage.
    }
    console.warn(
      "Import direct du TS échoué, relance avec --experimental-strip-types :",
      erreur.message,
    );
    execFileSync(
      process.execPath,
      ['--experimental-strip-types', scriptPath, ...process.argv.slice(2)],
      { stdio: 'inherit', env: { ...process.env, EPA_FLECHE_CAP_RELANCE: '1' } },
    );
    process.exit(0); // le sous-processus a déjà tout écrit.
  }
}

function pageHtml(taille, bordure, flecheSvg) {
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: ${taille}px; height: ${taille}px; overflow: hidden; background: transparent; }
  .puck {
    width: ${taille}px; height: ${taille}px; border-radius: 50%;
    background: ${DISQUE}; border: ${bordure}px solid ${LISERE};
    display: flex; align-items: center; justify-content: center;
  }
  svg { display: block; }
</style></head><body>
  <div class="puck">${flecheSvg}</div>
</body></html>`;
}

async function main() {
  const { iconSvgMarkup } = await chargerRegistreIcones();

  if (!existsSync(BRAVE)) {
    console.error(`Brave introuvable à l'emplacement attendu : ${BRAVE}`);
    process.exit(1);
  }

  const work = mkdtempSync(join(tmpdir(), 'epa-fleche-cap-'));
  try {
    for (const scale of [1, 2, 3]) {
      const taille = DIAMETRE_1X * scale;
      const bordure = BORDURE_1X * scale;
      const flecheSvg = iconSvgMarkup('navigation', {
        size: FLECHE_1X * scale,
        color: LISERE,
      });
      const html = pageHtml(taille, bordure, flecheSvg);
      const page = join(work, `fleche-cap${scale}x.html`);
      writeFileSync(page, html);

      const suffixe = scale === 1 ? '' : `@${scale}x`;
      const sortie = join(outDir, `fleche-cap${suffixe}.png`);
      execFileSync(
        BRAVE,
        [
          '--headless=new',
          `--window-size=${taille},${taille}`,
          '--hide-scrollbars',
          '--force-device-scale-factor=1',
          '--default-background-color=00000000',
          `--screenshot=${sortie}`,
          `file://${page}`,
        ],
        { stdio: 'ignore' },
      );
      console.log(`OK fleche-cap${suffixe}.png (${taille}×${taille})`);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  console.log(`Assets écrits dans ${outDir}`);
}

main().catch((erreur) => {
  console.error(erreur);
  process.exit(1);
});
