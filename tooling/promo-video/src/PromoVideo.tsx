import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { PLANS, type Plan } from "./durees";
import type { Format } from "./format";
import { CLAIR } from "./theme";
import { SCENES, PlanPlaceholder } from "./plans";
import { Wordmark, Legendes } from "./cartons/Legende";

/**
 * Le montage : chaque plan est une <Sequence> en coupe franche. Paramétré
 * par la liste de plans : montage principal (défaut) et cut 15 s partagent
 * les mêmes scènes.
 */
export const PromoVideo: React.FC<{
  format: Format;
  plans?: readonly Plan[];
  /** Piste masterisée correspondant au montage (scripts/mixage.mjs). */
  audioSrc?: string;
}> = ({ format, plans = PLANS, audioSrc = "audio/mix.m4a" }) => {
  return (
    <AbsoluteFill style={{ backgroundColor: CLAIR.paper }}>
      {plans.map((p) => {
        const Scene = SCENES[p.id] ?? PlanPlaceholder;
        return (
          <Sequence key={p.id} from={p.debut} durationInFrames={p.duree} name={p.id}>
            <Scene plan={p} plans={plans} format={format} />
          </Sequence>
        );
      })}
      <Wordmark plans={plans} />
      <Legendes plans={plans} />
      <Audio src={staticFile(audioSrc)} />
    </AbsoluteFill>
  );
};
