"use client";

import { useRef, useState } from "react";
import {
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
} from "motion/react";
import * as m from "motion/react-m";

import { WarningIcon } from "@/components/icons";
import { LandingCounter } from "@/components/landing-counter";
import { t } from "@/lib/i18n";

/** Tracé principal du panorama (viewBox 800 × 420). */
const TRAIL =
  "M 30 380 C 120 340 160 360 240 320 S 380 240 470 250 S 640 190 770 120";
/** Écart simulé : le randonneur quitte le sentier. */
const DEVIATION = "M 598 208 C 636 224 656 248 684 272";
/** Ligne de crête à l'horizon. */
const RIDGE =
  "M 0 150 L 110 84 L 205 138 L 320 58 L 430 126 L 555 76 L 675 136 L 800 96";
const CONTOURS = [
  "M -20 330 C 120 300 220 350 360 330 S 620 280 820 300",
  "M -20 280 C 130 250 240 300 380 280 S 640 230 820 250",
  "M -20 230 C 140 205 260 250 400 230 S 660 185 820 205",
];

/**
 * Section phare : le tracé se dessine au fil du scroll ; aux trois quarts,
 * une déviation apparaît et l'alerte hors-tracé se déclenche — la promesse
 * de l'app, jouée sous les yeux du visiteur.
 */
export function LandingGuidance() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 0.85", "end 0.45"],
  });
  const pathLength = useTransform(scrollYProgress, [0, 0.7], [0, 1]);
  const blaze1 = useTransform(scrollYProgress, [0.16, 0.26], [0, 1]);
  const blaze2 = useTransform(scrollYProgress, [0.36, 0.46], [0, 1]);
  const blaze3 = useTransform(scrollYProgress, [0.52, 0.62], [0, 1]);

  const [offRoute, setOffRoute] = useState(false);
  useMotionValueEvent(scrollYProgress, "change", (v) => setOffRoute(v > 0.72));
  const showAlert = reduce ? true : offRoute;

  return (
    <section ref={ref} className="border-b border-contour">
      <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-6 py-20 sm:py-28 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-semibold uppercase tracking-[0.2em] text-blaze">
              {t("landing.guidance.kicker")}
            </span>
            <span className="rounded-full bg-ink px-2.5 py-0.5 text-[11px] font-semibold text-paper">
              {t("landing.badges.mobileOnly")}
            </span>
          </div>
          <h2 className="max-w-lg font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
            {t("landing.guidance.title")}
          </h2>
          <p className="max-w-lg text-ink-soft">{t("landing.guidance.body")}</p>
          <ul className="flex flex-col gap-3">
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className="flex items-start gap-3 text-sm leading-relaxed">
                <span className="gr-blaze mt-0.5 shrink-0 scale-75" aria-hidden />
                {t(`landing.guidance.points.${i}`)}
              </li>
            ))}
          </ul>
          <LandingCounter
            value={50}
            suffix={t("landing.guidance.counterSuffix")}
            label={t("landing.guidance.counterLabel")}
          />
        </div>

        <div className="relative overflow-hidden rounded-3xl border border-contour bg-paper-raised p-4 shadow-sm">
          <svg viewBox="0 0 800 420" className="h-auto w-full" aria-hidden>
            <path
              d={RIDGE}
              fill="none"
              stroke="var(--ink-soft)"
              strokeOpacity="0.5"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <g
              fill="none"
              stroke="var(--ink-faint)"
              strokeOpacity="0.3"
              strokeWidth="1.1">
              {CONTOURS.map((d) => (
                <path key={d} d={d} />
              ))}
            </g>

            {/* Départ. */}
            <circle cx="30" cy="380" r="7" fill="var(--ink)" />
            <circle cx="30" cy="380" r="3" fill="var(--paper)" />

            <m.path
              d={TRAIL}
              fill="none"
              stroke="var(--trace)"
              strokeWidth="5"
              strokeLinecap="round"
              style={{ pathLength: reduce ? 1 : pathLength }}
            />

            {/* Déviation en pointillés quand l'alerte se déclenche. */}
            <m.path
              d={DEVIATION}
              fill="none"
              stroke="var(--blaze)"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeDasharray="2 9"
              initial={false}
              animate={{ opacity: showAlert ? 1 : 0 }}
              transition={{ duration: 0.3 }}
            />
            <m.circle
              cx="684"
              cy="272"
              r="8"
              fill="var(--paper-raised)"
              stroke="var(--blaze)"
              strokeWidth="3"
              initial={false}
              animate={{ opacity: showAlert ? 1 : 0, scale: showAlert ? 1 : 0.5 }}
              transition={{ type: "spring", stiffness: 320, damping: 20 }}
            />

            {/* Arrivée. */}
            <circle
              cx="770"
              cy="120"
              r="7"
              fill="var(--paper)"
              stroke="var(--trace)"
              strokeWidth="3"
            />

            {/* Balises GR qui s'allument au fil du tracé. */}
            {(
              [
                [238, 296, blaze1],
                [468, 226, blaze2],
                [636, 168, blaze3],
              ] as const
            ).map(([x, y, opacity]) => (
              <m.g
                key={x}
                transform={`translate(${x} ${y})`}
                style={{ opacity: reduce ? 1 : opacity }}>
                <rect width="18" height="6" rx="1" fill="var(--paper-raised)" />
                <rect y="6" width="18" height="6" rx="1" fill="var(--blaze)" />
              </m.g>
            ))}
          </svg>

          {/* Alerte hors-tracé. */}
          <m.div
            initial={false}
            animate={
              showAlert
                ? { opacity: 1, scale: 1, y: 0 }
                : { opacity: 0, scale: 0.85, y: 10 }
            }
            transition={{ type: "spring", stiffness: 320, damping: 22 }}
            className="absolute bottom-[14%] right-[5%] flex items-center gap-2 rounded-xl border-2 border-blaze bg-paper-raised px-3.5 py-2 text-sm font-semibold shadow-lg">
            <WarningIcon size={16} />
            {t("landing.guidance.alert")}
          </m.div>
        </div>
      </div>
    </section>
  );
}
