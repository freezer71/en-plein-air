// Génère assets/three-d/index.html en inlinant maplibre-gl (js + css) dans le
// template — aucun CDN, WebView auto-suffisante. maplibre-gl est fourni par le
// workspace (dépendance d'apps/web, hoisté à la racine). Relancer après un
// bump de maplibre-gl : `node scripts/build-three-d.mjs`.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const mobile = join(here, '..');
const root = join(mobile, '..', '..');

function findDist(name) {
  const candidates = [
    join(mobile, 'node_modules', 'maplibre-gl', 'dist', name),
    join(root, 'node_modules', 'maplibre-gl', 'dist', name),
    join(root, 'apps', 'web', 'node_modules', 'maplibre-gl', 'dist', name),
  ];
  const hit = candidates.find(existsSync);
  if (!hit) throw new Error(`Introuvable : maplibre-gl/dist/${name}`);
  return hit;
}

const css = readFileSync(findDist('maplibre-gl.css'), 'utf8');
const js = readFileSync(findDist('maplibre-gl.js'), 'utf8');

// Sécurité : un </script> littéral dans le bundle romprait l'inline.
if (js.includes('</script')) {
  throw new Error('maplibre-gl.js contient </script> — inline impossible tel quel');
}

const template = readFileSync(join(mobile, 'assets', 'three-d', 'index.template.html'), 'utf8');
const html = template
  .replace('/*__MAPLIBRE_CSS__*/', () => css)
  .replace('/*__MAPLIBRE_JS__*/', () => js);

const out = join(mobile, 'assets', 'three-d', 'index.html');
writeFileSync(out, html, 'utf8');
console.log(`OK ${out} (${(html.length / 1024).toFixed(0)} Ko)`);
