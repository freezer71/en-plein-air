import {
  CHECKLIST_ICONS,
  ICON_VIEWBOX,
  type ChecklistIconName,
} from "@epa/core";

/** Pictogramme de checklist — mêmes paths que le mobile (@epa/core). */
export function ChecklistIcon({
  name,
  size = 28,
  className,
}: {
  name: ChecklistIconName;
  size?: number;
  className?: string;
}) {
  const def = CHECKLIST_ICONS[name];
  return (
    <svg
      width={size}
      height={size}
      viewBox={ICON_VIEWBOX}
      className={className}
      aria-hidden="true">
      {def.paths.map((p, i) => (
        <path
          key={i}
          d={p.d}
          stroke={p.filled ? "none" : "currentColor"}
          strokeWidth={p.strokeWidth ?? 2}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill={p.filled ? "currentColor" : "none"}
        />
      ))}
    </svg>
  );
}
