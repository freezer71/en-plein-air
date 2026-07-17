import { LandingReveal } from "@/components/landing-reveal";
import { t } from "@/lib/i18n";

/**
 * Section feature générique de la landing : copy à gauche, visuel à droite
 * (inversé avec `reversed`). Tout le texte vient de `landing.<sectionKey>.*`.
 */
export function LandingFeature({
  sectionKey,
  pointCount = 3,
  reversed = false,
  tinted = false,
  mobileOnly = false,
  extra,
  visual,
}: {
  sectionKey: "offline" | "weather" | "bivouac" | "plan" | "gpx";
  pointCount?: number;
  reversed?: boolean;
  /** Fond légèrement teinté pour rythmer l'alternance des sections. */
  tinted?: boolean;
  mobileOnly?: boolean;
  /** Contenu additionnel sous les points (ex. compteur animé). */
  extra?: React.ReactNode;
  visual: React.ReactNode;
}) {
  return (
    <section
      className={`border-b border-contour ${tinted ? "bg-paper-sunken/40" : ""}`}>
      <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-6 py-16 sm:py-24 lg:grid-cols-2">
        <LandingReveal
          className={`flex flex-col gap-6 ${reversed ? "lg:order-2" : ""}`}>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-semibold uppercase tracking-[0.2em] text-blaze">
              {t(`landing.${sectionKey}.kicker`)}
            </span>
            {mobileOnly ? (
              <span className="rounded-full bg-ink px-2.5 py-0.5 text-[11px] font-semibold text-paper">
                {t("landing.badges.mobileOnly")}
              </span>
            ) : (
              <span className="rounded-full border border-contour bg-paper-raised px-2.5 py-0.5 text-[11px] font-semibold text-ink-soft">
                {t("landing.badges.webAndMobile")}
              </span>
            )}
          </div>
          <h2 className="max-w-lg font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
            {t(`landing.${sectionKey}.title`)}
          </h2>
          <p className="max-w-lg text-ink-soft">{t(`landing.${sectionKey}.body`)}</p>
          <ul className="flex flex-col gap-3">
            {Array.from({ length: pointCount }, (_, i) => (
              <li key={i} className="flex items-start gap-3 text-sm leading-relaxed">
                <span className="gr-blaze mt-0.5 shrink-0 scale-75" aria-hidden />
                {t(`landing.${sectionKey}.points.${i}`)}
              </li>
            ))}
          </ul>
          {extra}
        </LandingReveal>
        <LandingReveal delay={0.12} className={reversed ? "lg:order-1" : ""}>
          {visual}
        </LandingReveal>
      </div>
    </section>
  );
}
