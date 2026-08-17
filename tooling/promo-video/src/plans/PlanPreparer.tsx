import { Sequence, useCurrentFrame } from "remotion";
import { MICRO_COUPES } from "../durees";
import { PlanIa } from "./PlanIa";
import type { PlanScene } from "./index";

/**
 * Le montage éclair UI : 4 micro-coupes de ~22 f plein cadre —
 * carte → filtres → checklist → hors-ligne. Captures V12 réutilisées.
 * depuisSeconde du plan hors-ligne : 1.0 — leçon V12 (revue finale C1),
 * ne pas baisser sans re-vérifier le rendu à l'image.
 */
const MICROS: readonly { src: string; depuisSeconde: number }[] = [
  { src: "captures/prep-carte.mp4", depuisSeconde: 0.3 },
  { src: "captures/prep-filtres.mp4", depuisSeconde: 0.3 },
  { src: "captures/prep-checklist.mp4", depuisSeconde: 0.3 },
  { src: "captures/prep-horsligne.mp4", depuisSeconde: 1.0 },
];

export const PlanPreparer: PlanScene = ({ plan }) => {
  const frame = useCurrentFrame();
  const index = Math.min(
    MICROS.length - 1,
    MICRO_COUPES.filter((c) => frame >= c).length - 1,
  );
  const micro = MICROS[index];
  if (!micro) return null;
  const debut = MICRO_COUPES[index] ?? 0;
  const duree = (MICRO_COUPES[index + 1] ?? plan.duree) - debut;
  return (
    <Sequence from={debut} durationInFrames={duree} name={`micro-${index}`}>
      <PlanIa src={micro.src} depuisSeconde={micro.depuisSeconde} />
    </Sequence>
  );
};
