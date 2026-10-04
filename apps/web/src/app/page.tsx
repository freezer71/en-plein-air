import type { Metadata } from "next";
import Link from "next/link";

import { ArrowRightIcon } from "@/components/icons";
import { LandingCounter } from "@/components/landing-counter";
import { LandingCta } from "@/components/landing-cta";
import { LandingFeature } from "@/components/landing-feature";
import { LandingFx } from "@/components/landing-fx";
import { LandingGuidance } from "@/components/landing-guidance";
import { LandingHero } from "@/components/landing-hero";
import {
  BivouacIllustration,
  GpxIllustration,
  OfflineIllustration,
  PlanIllustration,
  WeatherIllustration,
} from "@/components/landing-illustrations";
import { LandingProofBar } from "@/components/landing-proof-bar";
import { LandingReveal } from "@/components/landing-reveal";
import { TrailCard } from "@/components/trail-card";
import { listTrails } from "@/lib/api";
import { t } from "@/lib/i18n";
import { LEGAL } from "@/lib/legal";
import { APP_STORE_URL, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

/** Données structurées : le site, son éditeur et l'app qu'il présente. */
const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#site`,
      name: t("app.name"),
      description: t("landing.meta.description"),
      url: SITE_URL,
      inLanguage: "fr",
      publisher: { "@id": `${SITE_URL}/#editeur` },
    },
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#editeur`,
      name: LEGAL.editor.tradeName,
      legalName: LEGAL.editor.legalName,
      url: LEGAL.editor.tradeNameUrl,
      email: LEGAL.contactEmail,
    },
    {
      "@type": "MobileApplication",
      "@id": `${SITE_URL}/#app`,
      name: t("app.name"),
      description: t("landing.meta.description"),
      operatingSystem: "iOS",
      applicationCategory: "TravelApplication",
      inLanguage: "fr",
      url: APP_STORE_URL,
      publisher: { "@id": `${SITE_URL}/#editeur` },
    },
  ],
};

/** La landing doit rester debout même sans API : échec silencieux. */
async function getFeaturedTrails() {
  try {
    const { trails } = await listTrails();
    return trails.slice(0, 4);
  } catch {
    return [];
  }
}

export default async function Home() {
  const featured = await getFeaturedTrails();

  return (
    <main className="flex-1">
      <script
        type="application/ld+json"
        // Contenu statique (i18n interne) ; « < » échappé par précaution.
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(JSON_LD).replace(/</g, "\\u003c"),
        }}
      />
      <LandingFx>
        <LandingHero />
        <LandingProofBar />
        <LandingGuidance />

        <LandingFeature
          sectionKey="offline"
          mobileOnly
          tinted
          visual={<OfflineIllustration />}
        />
        <LandingFeature
          sectionKey="weather"
          reversed
          visual={<WeatherIllustration />}
          extra={
            <LandingCounter
              value={7}
              suffix={t("landing.weather.counterSuffix")}
              label={t("landing.weather.counterLabel")}
            />
          }
        />
        <LandingFeature
          sectionKey="bivouac"
          tinted
          visual={<BivouacIllustration />}
        />
        <LandingFeature sectionKey="plan" reversed visual={<PlanIllustration />} />
        <LandingFeature sectionKey="gpx" tinted visual={<GpxIllustration />} />

        {featured.length > 0 && (
          <section className="border-b border-contour">
            <div className="mx-auto w-full max-w-6xl px-6 py-16 sm:py-24">
              <LandingReveal className="flex flex-col gap-3">
                <span className="text-sm font-semibold uppercase tracking-[0.2em] text-blaze">
                  {t("landing.featured.kicker")}
                </span>
                <h2 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
                  {t("landing.featured.title")}
                </h2>
                <p className="max-w-2xl text-ink-soft">
                  {t("landing.featured.subtitle")}
                </p>
              </LandingReveal>
              <ul className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                {featured.map((trail, i) => (
                  <li key={trail.id}>
                    <LandingReveal delay={i * 0.08} className="h-full">
                      <TrailCard trail={trail} />
                    </LandingReveal>
                  </li>
                ))}
              </ul>
              <LandingReveal className="mt-10">
                <Link
                  href="/sentiers"
                  className="inline-flex items-center gap-2 font-semibold text-ink underline decoration-blaze decoration-2 underline-offset-8 transition-colors hover:text-blaze">
                  {t("landing.featured.cta")}
                  <ArrowRightIcon size={16} />
                </Link>
              </LandingReveal>
            </div>
          </section>
        )}

        <LandingCta />
      </LandingFx>
    </main>
  );
}
