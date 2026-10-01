"use client";

import Link from "next/link";
import { useRef } from "react";
import { useReducedMotion, useScroll, useTransform } from "motion/react";
import * as m from "motion/react-m";

import { ArrowRightIcon } from "@/components/icons";
import { LandingPhoneMockup } from "@/components/landing-phone-mockup";
import { LandingStoreBadges } from "@/components/landing-store-badges";
import { t } from "@/lib/i18n";

/**
 * Hero « app-first » : le texte s'anime en CSS pur (.rise-in, visible avant
 * hydratation — LCP protégé), motion ne pilote que le parallax du téléphone
 * et de la texture de courbes de niveau.
 */
export function LandingHero() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start start", "end start"],
  });
  const yPhone = useTransform(scrollYProgress, [0, 1], [0, -60]);
  const yContours = useTransform(scrollYProgress, [0, 1], [0, 80]);

  return (
    <section ref={ref} className="relative overflow-hidden border-b border-contour">
      <m.div
        aria-hidden
        className="bg-contours absolute inset-x-0 -inset-y-24"
        style={{ y: reduce ? 0 : yContours }}
      />
      <div className="relative mx-auto grid w-full max-w-6xl items-center gap-14 px-6 py-20 sm:py-24 lg:grid-cols-[1.05fr_0.95fr] lg:gap-8">
        <div className="flex flex-col gap-7">
          <div className="rise-in rise-in-1 flex items-center gap-3 text-sm font-semibold uppercase tracking-[0.2em] text-blaze">
            <span className="gr-blaze" aria-hidden />
            {t("app.eyebrow")}
          </div>
          <h1 className="rise-in rise-in-slide max-w-xl font-display text-5xl font-semibold leading-[1.03] tracking-tight sm:text-6xl xl:text-7xl">
            {t("landing.hero.title")}
          </h1>
          <p className="rise-in rise-in-3 max-w-xl text-lg text-ink-soft">
            {t("landing.hero.subtitle")}
          </p>
          <div className="rise-in rise-in-3 inline-flex w-fit items-center gap-2 rounded-full border border-blaze/30 bg-blaze-soft/50 px-3.5 py-1.5 text-xs font-semibold text-blaze">
            <span className="relative flex size-2" aria-hidden>
              <span className="absolute inline-flex h-full w-full rounded-full bg-blaze opacity-60 motion-safe:animate-ping" />
              <span className="relative inline-flex size-2 rounded-full bg-blaze" />
            </span>
            {t("landing.hero.appBadge")}
          </div>
          <div className="rise-in rise-in-4 flex flex-wrap items-center gap-x-6 gap-y-4">
            <LandingStoreBadges />
            <Link
              href="/sentiers"
              className="inline-flex items-center gap-2 font-semibold text-ink underline decoration-blaze decoration-2 underline-offset-8 transition-colors hover:text-blaze">
              {t("landing.hero.ctaExplore")}
              <ArrowRightIcon size={16} />
            </Link>
          </div>
        </div>
        <m.div
          className="justify-self-center pb-2 lg:justify-self-end"
          style={{ y: reduce ? 0 : yPhone }}>
          <div className="rise-in rise-in-3 -rotate-3 transition-transform duration-500 hover:rotate-0">
            <LandingPhoneMockup />
          </div>
        </m.div>
      </div>
    </section>
  );
}
