export const EFFORT_LEVELS: Record<number, { bg: string; label: string }> = {
  1: { bg: "#2e7d46", label: "Facile" },
  2: { bg: "#6f7d1f", label: "Modéré" },
  3: { bg: "#b26a00", label: "Soutenu" },
  4: { bg: "#c24e12", label: "Difficile" },
  5: { bg: "#b3261e", label: "Très difficile" },
};

/** Cotation d'effort 1-5 : couleur + libellé + niveau (jamais couleur seule). */
export function EffortBadge({ level }: { level: number }) {
  const spec = EFFORT_LEVELS[level] ?? EFFORT_LEVELS[3];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold text-white"
      style={{ backgroundColor: spec.bg }}>
      {spec.label} · {level}/5
    </span>
  );
}
