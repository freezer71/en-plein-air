import Link from "next/link";

import { LandingReveal } from "@/components/landing-reveal";
import { LandingStoreBadges } from "@/components/landing-store-badges";
import { t } from "@/lib/i18n";

/** CTA final : l'application arrive — le web fait patienter. */
export function LandingCta() {
  return (
    <section className="bg-contours">
      <div className="mx-auto w-full max-w-6xl px-6 py-20 sm:py-28">
        <LandingReveal className="flex flex-col items-center gap-7 text-center">
          <span className="gr-blaze scale-125" aria-hidden />
          <h2 className="max-w-2xl font-display text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
            {t("landing.cta.title")}
          </h2>
          <p className="max-w-xl text-lg text-ink-soft">{t("landing.cta.body")}</p>
          <LandingStoreBadges />
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Link
              href="/sentiers"
              className="rounded-full bg-blaze px-7 py-3 font-semibold text-white shadow-md transition-transform hover:-translate-y-0.5">
              {t("landing.cta.secondary")}
            </Link>
            <Link
              href="/inscription"
              className="text-ink-soft underline underline-offset-4 hover:text-ink">
              {t("landing.cta.createAccount")}
            </Link>
          </div>
          <p className="max-w-xl text-xs text-ink-faint">
            {t("safety.disclaimer")} {t("safety.emergencyNumber")}.
          </p>
        </LandingReveal>
      </div>
    </section>
  );
}
