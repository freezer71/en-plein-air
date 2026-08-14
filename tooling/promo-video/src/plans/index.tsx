import { AbsoluteFill } from "remotion";
import type { Plan } from "../durees";
import { FRAUNCES } from "../fontes";
import type { Format } from "../format";
import { PapierVivant } from "../fond/PapierVivant";
import { CLAIR } from "../theme";

export type PlanScene = React.FC<{
  plan: Plan;
  plans: readonly Plan[];
  format: Format;
}>;

/** Aplat de travail pour les plans pas encore écrits. */
export const PlanPlaceholder: PlanScene = ({ plan }) => (
  <AbsoluteFill>
    <PapierVivant />
    <AbsoluteFill
      style={{
        alignItems: "center",
        justifyContent: "center",
        fontFamily: FRAUNCES,
        fontSize: 64,
        color: CLAIR.ink,
      }}>
      {plan.id}
    </AbsoluteFill>
  </AbsoluteFill>
);

/** Registre id → scène, rempli par les tâches 4 à 7. */
export const SCENES: Record<string, PlanScene> = {};
