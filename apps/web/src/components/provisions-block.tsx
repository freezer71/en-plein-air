import { computeProvisions, formatKgValue } from "@epa/core";

import { WaterIcon } from "@/components/icons";
import { t } from "@/lib/i18n";

/** Guide provisions d'un trip : rations par repas, total et conseil eau. */
export function ProvisionsBlock({
  days,
  people,
  waterPointCount,
}: {
  days: number;
  people: number;
  waterPointCount?: number;
}) {
  const plan = computeProvisions(days, people);
  return (
    <section>
      <h2 className="font-display text-2xl font-semibold">
        {t("provisions.title")}
      </h2>
      <ul className="mt-3 max-w-md divide-y divide-contour/60">
        {plan.lines.map((line) => (
          <li key={line.id} className="flex justify-between py-1.5">
            <span>{t(`provisions.lines.${line.id}`)}</span>
            <span className="text-ink-soft">
              {t("provisions.line", { count: line.count, grams: line.gramsPerUnit })}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 font-semibold" data-testid="provisions-total">
        {t("provisions.total", {
          kg: formatKgValue(plan.totalGrams),
          people,
          days,
        })}{" "}
        <span className="text-sm font-normal text-ink-faint">
          {t("provisions.perPersonDay", { grams: plan.gramsPerPersonDay })}
        </span>
      </p>
      <p className="mt-2 max-w-2xl text-sm text-ink-soft">
        {waterPointCount != null && waterPointCount > 0 && (
          <>
            <WaterIcon size={14} className="mr-1 inline-block align-[-0.15em]" />
            {t("provisions.waterPoints", { count: waterPointCount })}
            <br />
          </>
        )}
        {t("provisions.water")}
      </p>
    </section>
  );
}
