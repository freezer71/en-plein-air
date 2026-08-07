"use client";

import { useEffect, useRef, useState } from "react";
import {
  animate,
  useInView,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
} from "motion/react";
import * as m from "motion/react-m";

import type { UiIconName } from "@epa/core";

import { Icon } from "@/components/icons";
import { t } from "@/lib/i18n";

/** Écran du téléphone : mêmes proportions que le cadre (9 / 19.5). */
const VIEW_W = 280;
const VIEW_H = 606;

/** Tracé du sentier sur l'écran (coordonnées du viewBox). */
const TRAIL_PATH =
  "M 44 550 C 96 508 62 458 102 424 S 158 376 150 330 S 102 272 128 230 S 200 190 210 146 S 192 90 232 56";

/** Courbes de niveau du fond de carte, échos de la texture .bg-contours. */
const CONTOUR_PATHS = [
  "M -20 104 C 60 84 96 138 166 128 S 266 74 300 84",
  "M -20 192 C 70 172 104 226 174 216 S 274 162 300 172",
  "M -20 290 C 60 270 112 324 182 314 S 272 260 300 270",
  "M -20 396 C 70 376 112 430 182 420 S 282 366 300 376",
  "M -20 490 C 70 470 122 524 192 514 S 282 462 300 472",
];

/** Temps de marche du puck sur un tour (s) et longueur fictive du sentier (km). */
const LOOP_S = 16;
/** Pause du puck à chaque marqueur (s). */
const PAUSE_S = 1.4;
const TRAIL_KM = 5.6;
/** Position du puck quand la boucle est coupée (reduced motion). */
const STATIC_PROGRESS = 0.4;
/** Rayon (fraction du tracé) où un marqueur réagit au passage du puck. */
const NEAR = 0.032;

/** Marqueurs posés pendant la sortie, à une fraction du tracé. */
const MARKERS = [
  { at: 0.28, labelKey: "outing.markerKinds.tente", icon: "tente" },
  { at: 0.55, labelKey: "landing.hero.phone.markerWater", icon: "eau" },
  { at: 0.79, labelKey: "outing.markerKinds.amis", icon: "groupe" },
] as const satisfies readonly {
  at: number;
  labelKey: string;
  icon: UiIconName;
}[];

/** Keyframes de la boucle : chaque marqueur dupliqué = arrêt du puck. */
const LOOP_VALUES = [0, ...MARKERS.flatMap(({ at }) => [at, at]), 1];
const LOOP_DURATION_S = LOOP_S + MARKERS.length * PAUSE_S;
const LOOP_TIMES = LOOP_VALUES.map((v, i) => {
  const pausesEcoulees = Math.floor(i / 2);
  return (v * LOOP_S + pausesEcoulees * PAUSE_S) / LOOP_DURATION_S;
});
/** Décélère à l'approche d'un marqueur, réaccélère au départ ; les segments
    de pause (valeurs identiques) sont sans effet. */
const LOOP_EASE = LOOP_VALUES.slice(1).map((_, i) =>
  i % 2 === 0 ? ("easeInOut" as const) : ("linear" as const),
);

/**
 * Mockup de téléphone : l'écran de guidage de l'app. Le puck parcourt le
 * tracé en boucle (progression motion + getPointAtLength : géométrie exacte),
 * s'arrête un instant sur chaque marqueur — qui « réagit » à son passage —
 * et la distance restante décompte.
 */
export function LandingPhoneMockup() {
  const reduce = useReducedMotion();
  const frameRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const puckRef = useRef<SVGGElement>(null);
  const inView = useInView(frameRef, { amount: 0.2 });

  const progress = useMotionValue(STATIC_PROGRESS);
  const [markerPos, setMarkerPos] = useState<{ x: number; y: number }[]>([]);
  const [activeMarker, setActiveMarker] = useState<number | null>(null);

  const placePuck = (p: number) => {
    const path = pathRef.current;
    const puck = puckRef.current;
    if (!path || !puck) return;
    const len = path.getTotalLength();
    const pt = path.getPointAtLength(p * len);
    const ahead = path.getPointAtLength(Math.min(len, p * len + 2));
    const angle = (Math.atan2(ahead.y - pt.y, ahead.x - pt.x) * 180) / Math.PI;
    puck.setAttribute("transform", `translate(${pt.x} ${pt.y}) rotate(${angle})`);
  };

  // Géométrie réelle du tracé : positions des marqueurs + puck initial.
  useEffect(() => {
    const path = pathRef.current;
    if (!path) return;
    const len = path.getTotalLength();
    setMarkerPos(
      MARKERS.map(({ at }) => {
        const pt = path.getPointAtLength(at * len);
        return { x: pt.x, y: pt.y };
      }),
    );
    placePuck(progress.get());
  }, [progress]);

  // Boucle de progression — en pause hors viewport, coupée en reduced motion.
  useEffect(() => {
    if (reduce) {
      progress.set(STATIC_PROGRESS);
      return undefined;
    }
    if (!inView) return undefined;
    progress.set(0);
    const controls = animate(progress, LOOP_VALUES, {
      duration: LOOP_DURATION_S,
      times: LOOP_TIMES,
      ease: LOOP_EASE,
      repeat: Infinity,
    });
    return () => controls.stop();
  }, [reduce, inView, progress]);

  useMotionValueEvent(progress, "change", (p) => {
    placePuck(p);
    const idx = MARKERS.findIndex(({ at }) => Math.abs(p - at) < NEAR);
    setActiveMarker(idx === -1 ? null : idx);
  });

  const remaining = useTransform(
    progress,
    (p) => `${((1 - p) * TRAIL_KM).toFixed(1).replace(".", ",")} ${t("trails.km")}`,
  );

  return (
    <div
      ref={frameRef}
      role="img"
      aria-label={t("landing.hero.phone.alt")}
      className="relative aspect-[9/19.5] w-[260px] select-none sm:w-[300px]">
      {/* Coque : sombre dans les deux thèmes (bg-[#141b16] fixe, comme un vrai
          téléphone) ; l'écran à l'intérieur suit le thème via ses tokens. En
          thème sombre le liseré noir disparaît → on ajoute dark:ring-white/10. */}
      <div className="absolute inset-0 rounded-[2.8rem] bg-[#141b16] p-[7px] shadow-2xl ring-1 ring-black/20 dark:ring-white/10">
        <div className="relative h-full w-full overflow-hidden rounded-[2.35rem] bg-paper">
          <svg
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            preserveAspectRatio="xMidYMid meet"
            className="absolute inset-0 h-full w-full"
            aria-hidden>
            <g
              fill="none"
              stroke="var(--ink-faint)"
              strokeOpacity="0.28"
              strokeWidth="1.1">
              {CONTOUR_PATHS.map((d) => (
                <path key={d} d={d} />
              ))}
            </g>

            {/* Départ du sentier. */}
            <circle cx="44" cy="550" r="6" fill="var(--ink)" />
            <circle cx="44" cy="550" r="2.5" fill="var(--paper)" />

            <m.path
              ref={pathRef}
              d={TRAIL_PATH}
              stroke="var(--trace)"
              strokeWidth="4"
              strokeLinecap="round"
              fill="none"
              initial={reduce ? false : { pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 2.2, ease: "easeInOut" }}
            />

            {/* Arrivée. */}
            <circle
              cx="232"
              cy="56"
              r="6"
              fill="var(--paper)"
              stroke="var(--trace)"
              strokeWidth="2.5"
            />

            {/* Balises GR peintes le long du sentier. */}
            {(
              [
                [168, 300],
                [98, 468],
              ] as const
            ).map(([x, y]) => (
              <g key={x} transform={`translate(${x} ${y})`}>
                <rect width="15" height="5" rx="1" fill="var(--paper-raised)" />
                <rect y="5" width="15" height="5" rx="1" fill="var(--blaze)" />
              </g>
            ))}

            {/* Anneaux « ripple » quand le puck croise un marqueur. */}
            {markerPos.map((pos, i) => (
              <m.circle
                key={MARKERS[i]!.labelKey}
                cx={pos.x}
                cy={pos.y}
                r="12"
                fill="none"
                stroke="var(--blaze)"
                strokeWidth="2"
                style={{ transformBox: "fill-box", transformOrigin: "center" }}
                initial={false}
                animate={
                  activeMarker === i
                    ? { scale: [0.5, 1.9], opacity: [0.6, 0] }
                    : { scale: 0.5, opacity: 0 }
                }
                transition={
                  activeMarker === i
                    ? { duration: 1.1, repeat: Infinity, ease: "easeOut" }
                    : { duration: 0.2 }
                }
              />
            ))}

            {/* Puck de position : halo pulsant + flèche de cap. */}
            <g ref={puckRef} transform="translate(150 330) rotate(-100)">
              <m.circle
                r="13"
                fill="var(--trace)"
                style={{ transformBox: "fill-box", transformOrigin: "center" }}
                initial={false}
                animate={
                  reduce
                    ? { opacity: 0.22 }
                    : { opacity: [0.3, 0.1, 0.3], scale: [0.85, 1.3, 0.85] }
                }
                transition={
                  reduce
                    ? { duration: 0 }
                    : { duration: 2.4, repeat: Infinity, ease: "easeInOut" }
                }
              />
              <circle
                r="7"
                fill="var(--paper-raised)"
                stroke="var(--trace)"
                strokeWidth="2.5"
              />
              <path d="M 12 0 L 2 5 L 2 -5 Z" fill="var(--trace)" />
            </g>
          </svg>

          {/* Marqueurs posés pendant la sortie — réagissent au passage. */}
          {markerPos.map((pos, i) => {
            const marker = MARKERS[i]!;
            const active = activeMarker === i;
            return (
              <m.div
                key={marker.labelKey}
                className={`absolute inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-medium shadow-sm ${
                  active
                    ? "border-blaze bg-paper-raised text-blaze shadow-md"
                    : "border-contour bg-paper-raised/95"
                }`}
                style={{
                  left: `${(pos.x / VIEW_W) * 100}%`,
                  top: `${(pos.y / VIEW_H) * 100}%`,
                }}
                initial={false}
                animate={{ x: "-50%", y: "-150%", scale: active ? 1.15 : 1 }}
                transition={{ type: "spring", stiffness: 380, damping: 22 }}>
                <Icon name={marker.icon} size={12} />
                {t(marker.labelKey)}
              </m.div>
            );
          })}

          {/* Bandeau haut : sentier en cours + état du guidage. */}
          <div className="absolute inset-x-3 top-9 flex items-center justify-between gap-2">
            <span className="truncate rounded-full border border-contour bg-paper-raised/95 px-3 py-1.5 text-[11px] font-semibold shadow-sm">
              {t("landing.hero.phone.trailName")}
            </span>
            <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-contour bg-paper-raised/95 px-2.5 py-1.5 text-[10px] font-medium text-ink-soft shadow-sm">
              <span className="relative flex size-2" aria-hidden>
                <span className="absolute inline-flex h-full w-full rounded-full bg-blaze opacity-60 motion-safe:animate-ping" />
                <span className="relative inline-flex size-2 rounded-full bg-blaze" />
              </span>
              {t("landing.hero.phone.guidanceLive")}
            </span>
          </div>

          {/* Carte de stats de sortie — le « Restant » décompte en direct. */}
          <div className="absolute inset-x-3 bottom-3 grid grid-cols-3 gap-1 rounded-2xl border border-contour bg-paper-raised/95 p-3 shadow-lg">
            <div className="flex flex-col items-center gap-0.5">
              <span className="text-[9px] font-medium uppercase tracking-[0.12em] text-ink-faint">
                {t("landing.hero.phone.remainingLabel")}
              </span>
              <m.span className="text-sm font-semibold tabular-nums">
                {remaining}
              </m.span>
            </div>
            <div className="flex flex-col items-center gap-0.5">
              <span className="text-[9px] font-medium uppercase tracking-[0.12em] text-ink-faint">
                {t("landing.hero.phone.headingLabel")}
              </span>
              <span className="text-sm font-semibold tabular-nums">
                {t("landing.hero.phone.headingValue")}
              </span>
            </div>
            <div className="flex flex-col items-center gap-0.5">
              <span className="text-[9px] font-medium uppercase tracking-[0.12em] text-ink-faint">
                {t("landing.hero.phone.elapsedLabel")}
              </span>
              <span className="text-sm font-semibold tabular-nums">
                {t("landing.hero.phone.elapsedValue")}
              </span>
            </div>
          </div>

          {/* Encoche. */}
          <div className="absolute left-1/2 top-2.5 h-5 w-20 -translate-x-1/2 rounded-full bg-[#141b16]" />
        </div>
      </div>
    </div>
  );
}
