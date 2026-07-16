"use client";

import { PACK_DIAGRAM, type PackZone } from "@epa/core";

import { t } from "@/lib/i18n";

/**
 * Coupe illustrée du sac à dos (dos du randonneur à gauche) : zones de
 * rangement cliquables — la zone sélectionnée filtre la checklist.
 */
export function PackDiagram({
  selectedZone,
  onZonePress,
}: {
  selectedZone: PackZone | null;
  onZonePress: (zone: PackZone | null) => void;
}) {
  return (
    <figure className="mx-auto w-full max-w-xs">
      <svg viewBox={PACK_DIAGRAM.viewBox} className="w-full text-ink" role="img"
        aria-label={t("checklist.packTitle")}>
        {PACK_DIAGRAM.zones.map((z) => {
          const selected = selectedZone === z.zone;
          return (
            <path
              key={z.zone}
              d={z.path}
              fill={selected ? "rgba(192, 51, 27, 0.22)" : "currentColor"}
              fillOpacity={selected ? 1 : 0.07}
              stroke={selected ? "#c0331b" : "currentColor"}
              strokeOpacity={selected ? 1 : 0.3}
              strokeWidth={selected ? 2 : 1}
              className="cursor-pointer focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-blaze"
              data-testid={`pack-zone-${z.zone}`}
              role="button"
              tabIndex={0}
              aria-pressed={selected}
              aria-label={t(`checklist.zones.${z.zone}`)}
              onClick={() => onZonePress(selected ? null : z.zone)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onZonePress(selected ? null : z.zone);
                }
              }}
            />
          );
        })}
        <path
          d={PACK_DIAGRAM.outlinePath}
          fill="none"
          stroke="currentColor"
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {PACK_DIAGRAM.zones.map((z) => (
          <text
            key={`label-${z.zone}`}
            x={z.label.x}
            y={z.label.y}
            textAnchor="middle"
            fontSize={11}
            fontWeight={selectedZone === z.zone ? 700 : 400}
            fill={selectedZone === z.zone ? "#c0331b" : "currentColor"}
            fillOpacity={selectedZone === z.zone ? 1 : 0.65}
            className="pointer-events-none select-none">
            {SHORT_LABELS[z.zone]}
          </text>
        ))}
      </svg>
      <figcaption className="mt-1 text-center text-xs text-ink-faint">
        {selectedZone ? t(`checklist.zones.${selectedZone}`) : t("checklist.packHint")}
      </figcaption>
    </figure>
  );
}

const SHORT_LABELS: Record<PackZone, string> = {
  fond: "Fond",
  dos: "Dos",
  milieu: "Milieu",
  haut: "Dessus",
  rabat: "Rabat",
  poches: "Poche",
  exterieur: "Extérieur",
};
