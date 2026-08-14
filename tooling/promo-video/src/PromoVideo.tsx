import { AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { STATIONS, type Station } from "./durees";
import { FRAUNCES } from "./fontes";
import type { Format } from "./format";
import { CLAIR } from "./theme";
import { PapierVivant } from "./fond/PapierVivant";
import { Telephone } from "./telephone/Telephone";
import { Ecran } from "./telephone/Ecran";
import { POSE_NEUTRE, ajoute, derive } from "./telephone/poses";
import { Wordmark, Legendes } from "./cartons/Legende";

/** Composant de test : affiche le téléphone avec dérive (Step 5 de Task 3). */
const TelephoneTest: React.FC = () => {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();
  return (
    <Telephone pose={ajoute(POSE_NEUTRE, derive(frame, 1.5))} largeur={width * 0.5}>
      <Ecran />
    </Telephone>
  );
};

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
            <TelephoneTest />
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
      <Wordmark stations={stations} />
      <Legendes stations={stations} />
      <Audio src={staticFile(audioSrc)} />
    </AbsoluteFill>
  );
};
