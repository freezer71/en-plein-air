"use client";

import type { ChecklistSection, PackZone } from "@epa/core";

import { ChecklistIcon } from "@/components/checklist-icon";
import { CheckIcon } from "@/components/icons";
import { t } from "@/lib/i18n";

/**
 * Checklist illustrée par sections : pictogramme, libellé, quantité, zone de
 * rangement et case à cocher. `highlightZone` (coupe du sac) estompe les
 * items des autres zones. À l'impression, les cases se vident (checklist
 * papier à cocher au crayon).
 */
export function ChecklistView({
  sections,
  checkedIds,
  onToggle,
  highlightZone,
}: {
  sections: ChecklistSection[];
  checkedIds: string[];
  onToggle: (itemId: string) => void;
  highlightZone?: PackZone | null;
}) {
  const checked = new Set(checkedIds);

  return (
    <div className="space-y-6">
      {sections.map((section) => (
        <section key={section.id}>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-faint">
            {t(`checklist.sections.${section.id}`)}
          </h3>
          <ul className="mt-2 divide-y divide-contour/60">
            {section.items.map((item) => {
              const isChecked = checked.has(item.id);
              const dimmed = highlightZone != null && item.zone !== highlightZone;
              return (
                <li key={item.id} className={dimmed ? "opacity-30" : undefined}>
                  <button
                    type="button"
                    onClick={() => onToggle(item.id)}
                    data-testid={`checklist-item-${item.id}`}
                    role="checkbox"
                    aria-checked={isChecked}
                    className="flex w-full items-center gap-4 py-2 text-left">
                    <ChecklistIcon
                      name={item.icon}
                      size={30}
                      className={isChecked ? "text-ink-faint" : "text-ink"}
                    />
                    <span className="flex-1">
                      <span
                        className={
                          isChecked ? "text-ink-faint line-through" : "text-ink"
                        }>
                        {t(`checklist.items.${item.id}`)}
                        {item.qty != null && (
                          <span className="ml-2 text-sm text-ink-soft">
                            {t(`checklist.qty.${item.qtyUnit ?? "u"}`, {
                              count: item.qty,
                            })}
                          </span>
                        )}
                      </span>
                      <span className="block text-xs text-ink-faint">
                        {t(`checklist.zones.${item.zone}`)}
                        {item.reasonKey ? ` · ${t(item.reasonKey)}` : ""}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={`print-checkbox flex h-6 w-6 items-center justify-center rounded-md border-2 ${
                        isChecked
                          ? "border-blaze bg-blaze text-white"
                          : "border-contour text-transparent"
                      }`}>
                      <CheckIcon size={14} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
