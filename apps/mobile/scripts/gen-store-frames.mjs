#!/usr/bin/env node
/**
 * Visuels marketing App Store : habille chaque capture brute (générée par
 * maestro/store-captures.yaml) d'une accroche + d'un cadre iPhone sur fond
 * charte (crème papier, courbes de niveau ; variante vert sapin sombre),
 * rendus en 1284×2778 via Brave headless.
 *
 * Usage :
 *   node scripts/gen-store-frames.mjs <dossier-captures> <dossier-sortie>
 *
 * Tout est inliné (fonts TTF en base64, capture en base64, SVG des contours) :
 * aucune dépendance npm, aucun accès réseau.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BRAVE = '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';
const W = 1284;
const H = 2778;

const [, , srcDir, outDir] = process.argv;
if (!srcDir || !outDir) {
  console.error('Usage : node scripts/gen-store-frames.mjs <dossier-captures> <dossier-sortie>');
  process.exit(1);
}

// Panneaux dans l'ordre d'upload ASC. `em` = segment de l'accroche en rouge
// balisage ; `variante` sombre = fond vert sapin (panneau du thème sombre).
const PANELS = [
  {
    file: '01-explorer-carte.png',
    title: 'Tous les sentiers balisés, <em>autour de vous</em>',
    subtitle: 'La vallée de Chamonix pour commencer — la France entière arrive.',
    variant: 'creme',
  },
  {
    file: '02-fiche-sentier.png',
    title: 'Distance, dénivelé, <em>eau et bivouacs</em>',
    subtitle: 'Tout ce qui compte, sur une seule fiche.',
    variant: 'creme',
  },
  {
    file: '03-guidage.png',
    title: 'Un guidage GPS lisible, <em>même sans réseau</em>',
    subtitle: 'Le tracé et vos repères restent consultables en pleine montagne.',
    variant: 'creme',
  },
  {
    file: '04-guidage-details.png',
    title: 'Votre progression, <em>au mètre près</em>',
    subtitle: 'Parcouru, écart au tracé, profil passé et à venir.',
    variant: 'creme',
  },
  {
    file: '05-planifier-trip.png',
    title: 'Découpez votre trek, <em>bivouaquez près de l’eau</em>',
    subtitle: 'Étapes équilibrées et points d’eau visibles sur la carte.',
    variant: 'creme',
  },
  {
    file: '06-explorer-liste.png',
    title: 'Choisissez selon <em>l’effort réel</em>, pas au hasard',
    subtitle: 'Cotation, dénivelé et durée estimée pour chaque sentier.',
    variant: 'creme',
  },
  {
    file: '07-meteo-bivouac.png',
    title: 'La météo d’altitude et <em>le prochain point d’eau</em>',
    subtitle: 'Coucher du soleil, spots de bivouac : décidez en marchant.',
    variant: 'creme',
  },
  {
    file: '08-explorer-sombre.png',
    title: 'Confortable <em>de l’aube à la nuit</em>',
    subtitle: 'Thème clair, sombre ou réglé sur le système.',
    variant: 'sombre',
  },
  {
    file: '09-onboarding.png',
    title: 'La montagne balisée, <em>dans votre poche</em>',
    subtitle: 'Randonnée & bivouac en France.',
    variant: 'creme',
  },
];

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, '../../..');

function fontB64(rel) {
  return readFileSync(join(repoRoot, 'node_modules/@expo-google-fonts', rel)).toString('base64');
}
const fraunces = fontB64('fraunces/600SemiBold/Fraunces_600SemiBold.ttf');
const archivo = fontB64('archivo/400Regular/Archivo_400Regular.ttf');
const archivoSemi = fontB64('archivo/600SemiBold/Archivo_600SemiBold.ttf');

// Courbes de niveau (epa-bg.svg) déclinées par variante, en data URI.
function contoursSvg(stroke, opacity) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><g fill="none" stroke="${stroke}" stroke-opacity="${opacity}" stroke-width="10"><path d="M-40 872 C 200 822, 320 922, 560 872 S 900 812, 1070 862"/><path d="M-40 946 C 220 896, 340 996, 580 946 S 920 886, 1070 936"/><path d="M-40 150 C 200 100, 320 200, 560 150 S 900 90, 1070 140"/></g></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

const THEMES = {
  creme: {
    bg: '#f6f3ea',
    title: '#1e3a2b',
    em: '#c0331b',
    subtitle: '#4c6357',
    contours: contoursSvg('#8a9a90', '0.35'),
    bezel: '#1b241e',
    shadow: 'rgba(30, 58, 43, 0.28)',
  },
  sombre: {
    bg: '#131a15',
    title: '#e9e6da',
    em: '#e4593f',
    subtitle: '#a9b5ac',
    contours: contoursSvg('#3d4c42', '0.5'),
    bezel: '#000000',
    shadow: 'rgba(0, 0, 0, 0.55)',
  },
};

function pageHtml(panel, shotB64) {
  const t = THEMES[panel.variant];
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  @font-face { font-family: Fraunces; src: url(data:font/ttf;base64,${fraunces}); }
  @font-face { font-family: Archivo; src: url(data:font/ttf;base64,${archivo}); font-weight: 400; }
  @font-face { font-family: Archivo; src: url(data:font/ttf;base64,${archivoSemi}); font-weight: 600; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: ${W}px; height: ${H}px; overflow: hidden; }
  body {
    background: ${t.bg} url(${t.contours}) 0 -120px / 1284px auto no-repeat;
    display: flex; flex-direction: column; align-items: center;
  }
  .accroche {
    font-family: Fraunces, serif; font-weight: 600;
    font-size: 96px; line-height: 1.14; letter-spacing: -0.5px;
    color: ${t.title}; text-align: center;
    margin: 150px 90px 0; text-wrap: balance;
  }
  .accroche em { font-style: normal; color: ${t.em}; }
  .sous-titre {
    font-family: Archivo, sans-serif; font-weight: 400;
    font-size: 42px; line-height: 1.35; color: ${t.subtitle};
    text-align: center; margin: 44px 130px 0; text-wrap: balance;
  }
  .device {
    margin-top: 78px;
    width: 950px; flex: none;
    border-radius: 120px;
    background: ${t.bezel};
    padding: 26px;
    box-shadow: 0 60px 140px ${t.shadow};
  }
  .device img {
    display: block; width: 100%;
    border-radius: 96px;
  }
</style></head><body>
  <h1 class="accroche">${panel.title}</h1>
  <p class="sous-titre">${panel.subtitle}</p>
  <div class="device"><img src="data:image/png;base64,${shotB64}"></div>
</body></html>`;
}

mkdirSync(outDir, { recursive: true });
const work = join(outDir, '.pages');
mkdirSync(work, { recursive: true });

for (const panel of PANELS) {
  const src = join(srcDir, panel.file);
  if (!existsSync(src)) {
    console.error(`Attention : ${panel.file} absent de ${srcDir} — panneau sauté`);
    continue;
  }
  const html = pageHtml(panel, readFileSync(src).toString('base64'));
  const page = join(work, panel.file.replace('.png', '.html'));
  writeFileSync(page, html);
  const out = resolve(join(outDir, panel.file));
  execFileSync(BRAVE, [
    '--headless=new',
    `--window-size=${W},${H}`,
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    `--screenshot=${out}`,
    `file://${resolve(page)}`,
  ], { stdio: 'ignore' });
  console.log(`OK ${panel.file}`);
}
console.log(`Visuels écrits dans ${outDir}`);
