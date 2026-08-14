import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { STATIONS, type Station } from "./durees";
import { FRAUNCES } from "./fontes";
import type { Format } from "./format";
import { CLAIR } from "./theme";
import { PapierVivant } from "./fond/PapierVivant";

/**
 * Le montage : chaque station est une <Sequence> en coupe franche.
 * Paramétré par la liste de stations : montage principal (défaut) et
 * cut 15 s partagent les mêmes scènes. Les scènes réelles remplacent
 * le placeholder au fil des tâches (registre src/stations/, Task 6).
 */
export const PromoVideo: React.FC<{
  format: Format;
  stations?: readonly Station[];
  /** Piste masterisée correspondant au montage (scripts/mixage.mjs). */
  audioSrc?: string;
}> = ({ format, stations = STATIONS, audioSrc = "audio/mix.m4a" }) => {
  return (
    <AbsoluteFill style={{ backgroundColor: CLAIR.paper }}>
      {stations.map((st) => (
        <Sequence key={st.id} from={st.debut} durationInFrames={st.duree} name={st.id}>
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
              {st.id} — {st.duree} f
            </AbsoluteFill>
          </AbsoluteFill>
        </Sequence>
      ))}
      <Audio src={staticFile(audioSrc)} />
    </AbsoluteFill>
  );
};
