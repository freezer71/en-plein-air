import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { reperes } from "../durees";
import { PlanIa } from "./PlanIa";
import type { PlanScene } from "./index";

/**
 * La vigilance météo plein cadre (capture V12 orage.mp4, calée sur
 * l'écran d'alerte) ; secousse brève à r.tonnerre — impulsion amortie,
 * fréquences fixes (déterministe au rendu).
 */
export const PlanMeteo: PlanScene = ({ plan, plans }) => {
  const frame = useCurrentFrame();
  const local = frame; // la Sequence du plan remet la frame à zéro
  const tonnerreLocal = reperes(plans).tonnerre - plan.debut;
  const depuis = local - tonnerreLocal;
  const force =
    depuis >= 0
      ? interpolate(depuis, [0, 14], [1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : 0;
  const dx = Math.sin(depuis * 2.7) * 14 * force;
  const dy = Math.cos(depuis * 3.4) * 9 * force;
  return (
    <AbsoluteFill style={{ transform: `translate(${dx}px, ${dy}px) scale(${1 + 0.015 * force})` }}>
      <PlanIa src="captures/orage.mp4" depuisSeconde={3.5} />
    </AbsoluteFill>
  );
};
