"use client";

import { domAnimation, LazyMotion, MotionConfig } from "motion/react";

/**
 * Enveloppe d'animation de la landing. `domAnimation` en lazy (≈ 15 kb) et
 * `strict` : tout `motion.*` complet importé par erreur lève une erreur —
 * seuls les composants `m.*` allégés sont autorisés sous cet arbre.
 */
export function LandingFx({ children }: { children: React.ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
