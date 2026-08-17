import { AbsoluteFill } from "remotion";
import type { Plan } from "../durees";
import { FRAUNCES } from "../fontes";
import type { Format } from "../format";
import { PapierVivant } from "../fond/PapierVivant";
import { CLAIR } from "../theme";
import { PlanCta } from "./PlanCta";
import { PlanIa } from "./PlanIa";
import { PlanPreparer } from "./PlanPreparer";
import { PlanMeteo } from "./PlanMeteo";
import { PlanSignature } from "./PlanSignature";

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

/** Fabrique une scène pour un plan en prise de vues plein cadre (`PlanIa`). */
const planVideo = (src: string, depuisSeconde = 0): PlanScene => {
  const Scene: PlanScene = () => <PlanIa src={src} depuisSeconde={depuisSeconde} />;
  return Scene;
};

/** Registre id → scène, rempli par les tâches 4 à 7. */
export const SCENES: Record<string, PlanScene> = {
  foret: planVideo("ia/foret.mp4"),
  duo: planVideo("ia/duo.mp4"),
  sac: planVideo("ia/sac.mp4"),
  montee: planVideo("ia/montee.mp4"),
  ciel: planVideo("ia/ciel.mp4"),
  sommet: planVideo("ia/sommet.mp4"),
  preparer: PlanPreparer,
  meteo: PlanMeteo,
  signature: PlanSignature,
  cta: PlanCta,
};
