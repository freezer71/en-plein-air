import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Garde-fou : aucun emoji ni glyphe-icône dans le code de l'app et du site.
 * Tout pictogramme d'interface passe par le registre `UI_ICONS`.
 *
 * Ce test lit les sources du monorepo (il tourne depuis packages/core, mais la
 * règle vaut pour tout le dépôt) : ajouter un « ⛺ » dans un composant fait
 * échouer `pnpm test`, en CI comme en local.
 */

const REPO = resolve(__dirname, "../../../..");
const SCANNED = [
  "apps/mobile/src",
  "apps/mobile/scripts",
  "apps/web/src",
  "packages/core/src",
  "packages/i18n/src",
  "packages/api-client/src",
];
const EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".json", ".css"];

/**
 * Plages réellement pictographiques. Volontairement hors périmètre :
 *   - les flèches simples (U+2190-21FF) et les opérateurs mathématiques, qui
 *     servent à la prose technique des commentaires (« clair -> sombre », « - ») ;
 *   - les traits de filet (U+2500-257F) des bandeaux de section.
 * Un caractère de ces plages réintroduit comme icône passerait donc ; un emoji,
 * jamais.
 */
const PICTOGRAM_RANGES: [number, number][] = [
  [0x1f000, 0x1faff], // emojis
  [0x2300, 0x23ff], // symboles techniques (réticule, chronomètre)
  [0x25a0, 0x25ff], // formes géométriques (triangle, disque, carré)
  [0x2600, 0x27bf], // symboles divers et dingbats (tente, soleil, étoile, coche)
  [0x2b00, 0x2bff], // étoiles et flèches ornées
  [0xff01, 0xff5e], // pleine largeur détournée en icône (plus, moins)
];

/** Un caractère est suspect s'il pourrait servir de pictogramme. */
function isPictogram(ch: string): boolean {
  const cp = ch.codePointAt(0)!;
  if (cp < 128) return false;
  // Sélecteur de variante emoji : présent dès qu'un symbole est rendu en emoji.
  if (cp === 0xfe0f || cp === 0x20e3) return true;
  if (cp === 0x2139) return true; // « i » cerclé
  return PICTOGRAM_RANGES.some(([lo, hi]) => cp >= lo && cp <= hi);
}

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return out; // Dossier absent (build partiel) : rien à vérifier.
  }
  for (const entry of entries) {
    if (entry === "node_modules" || entry.startsWith(".")) continue;
    // Ce fichier cite les caractères interdits : il ne peut pas s'auto-scanner.
    if (entry === "no-emoji.test.ts") continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full));
    else if (EXTENSIONS.some((e) => entry.endsWith(e))) out.push(full);
  }
  return out;
}

describe("aucun emoji dans l'interface", () => {
  it("scanne bien les sources (garde-fou du garde-fou)", () => {
    const files = SCANNED.flatMap((d) => sourceFiles(join(REPO, d)));
    expect(files.length).toBeGreaterThan(100);
  });

  it("aucun pictogramme en dur dans le code", () => {
    const coupables: string[] = [];
    for (const dir of SCANNED) {
      for (const file of sourceFiles(join(REPO, dir))) {
        const lines = readFileSync(file, "utf8").split("\n");
        lines.forEach((line, i) => {
          const found = [...line].filter(isPictogram);
          if (found.length > 0) {
            coupables.push(
              `${relative(REPO, file)}:${i + 1} → ${[...new Set(found)].join(" ")}`,
            );
          }
        });
      }
    }
    // Ce test s'auto-documente : le message liste les fichiers à corriger.
    expect(coupables, `Pictogrammes en dur — passer par UI_ICONS :\n${coupables.join("\n")}`).toEqual([]);
  });
});
