import { t } from "@/lib/i18n";

// Couleur seule ici ; le libellé de cotation vient de `trails.effortLabels`.
// Palette fixe (hex) dans les deux thèmes : échelle signalétique constante
// vert→rouge, sur laquelle le texte blanc reste lisible (aplats saturés).
export const EFFORT_LEVELS: Record<number, { bg: string }> = {
  1: { bg: "#2e7d46" },
  2: { bg: "#6f7d1f" },
  3: { bg: "#b26a00" },
  4: { bg: "#c24e12" },
  5: { bg: "#b3261e" },
};

/** Cotation d'effort 1-5 : couleur + libellé + niveau (jamais couleur seule). */
export function EffortBadge({ level }: { level: number }) {
  const known = EFFORT_LEVELS[level] ? level : 3;
  const spec = EFFORT_LEVELS[known];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold text-white"
      style={{ backgroundColor: spec!.bg }}>
      {t(`trails.effortLabels.${known - 1}`)} · {level}/5
    </span>
  );
}
