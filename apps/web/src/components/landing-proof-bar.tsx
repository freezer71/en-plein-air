import { t } from "@/lib/i18n";

/** Bande de crédibilité : les sources et méthodes qui font foi. */
export function LandingProofBar() {
  return (
    <section
      aria-label={t("landing.proof.label")}
      className="border-b border-contour bg-paper-sunken/60">
      <ul className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-center gap-x-10 gap-y-3 px-6 py-5 text-sm text-ink-soft">
        {[0, 1, 2, 3].map((i) => (
          <li key={i} className="flex items-center gap-2.5">
            <span className="size-1.5 rounded-full bg-blaze/70" aria-hidden />
            {t(`landing.proof.items.${i}`)}
          </li>
        ))}
      </ul>
    </section>
  );
}
