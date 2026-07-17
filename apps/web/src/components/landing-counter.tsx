"use client";

import { useEffect, useRef } from "react";
import {
  animate,
  useInView,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import * as m from "motion/react-m";

/** Compteur qui grimpe jusqu'à sa valeur au premier passage à l'écran. */
export function LandingCounter({
  value,
  suffix,
  label,
}: {
  value: number;
  suffix?: string;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "-60px" });
  const reduce = useReducedMotion();
  const count = useMotionValue(0);
  const rounded = useTransform(count, (v) => Math.round(v));

  useEffect(() => {
    if (reduce) {
      count.set(value);
      return undefined;
    }
    if (!inView) return undefined;
    const controls = animate(count, value, { duration: 1.4, ease: "easeOut" });
    return () => controls.stop();
  }, [inView, reduce, count, value]);

  return (
    <div ref={ref} className="flex items-baseline gap-3">
      <span className="font-display text-5xl font-semibold tabular-nums text-blaze">
        <m.span>{rounded}</m.span>
        {suffix}
      </span>
      <span className="max-w-44 text-sm leading-snug text-ink-soft">{label}</span>
    </div>
  );
}
