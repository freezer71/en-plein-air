import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { STATIONS, type Station } from "./durees";
import type { Format } from "./format";
import { CLAIR } from "./theme";
import { SCENES, StationPlaceholder } from "./stations";
import { Wordmark, Legendes } from "./cartons/Legende";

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
      {stations.map((st) => {
        const Scene = SCENES[st.id] ?? StationPlaceholder;
        return (
          <Sequence key={st.id} from={st.debut} durationInFrames={st.duree} name={st.id}>
            <Scene station={st} stations={stations} format={format} />
          </Sequence>
        );
      })}
      <Wordmark stations={stations} />
      <Legendes stations={stations} />
      <Audio src={staticFile(audioSrc)} />
    </AbsoluteFill>
  );
};
