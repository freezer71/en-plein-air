import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { LignesEditoriales } from "./cartons/LigneEditoriale";
import { SousTitres } from "./cartons/SousTitres";
import { CHAPITRES, VO_ACTIVE, type Chapitre } from "./durees";
import type { Format } from "./format";
import { SOMBRE } from "./theme";
import { SCENES, ScenePlaceholder } from "./scenes";

/** Le mix (VO + musique) est masterisé hors Remotion par scripts/mixage.mjs. */
const MIX_DISPONIBLE = true;

/**
 * Le montage : chaque chapitre est une <Sequence> en coupe franche
 * (aucun chevauchement — les plongées blaze portent les transitions).
 * Paramétré par la liste de chapitres : le montage principal (défaut)
 * et le cut 15 s partagent les mêmes scènes.
 */
export const PromoVideo: React.FC<{
  format: Format;
  chapitres?: readonly Chapitre[];
  /** Piste masterisée correspondant au montage (voir scripts/mixage.mjs). */
  audioSrc?: string;
}> = ({ format, chapitres = CHAPITRES, audioSrc = "audio/mix.m4a" }) => {
  return (
    <AbsoluteFill style={{ backgroundColor: SOMBRE.paper }}>
      {chapitres.map((chap) => {
        const Scene = SCENES[chap.id] ?? ScenePlaceholder;
        return (
          <Sequence
            key={chap.id}
            from={chap.debut}
            durationInFrames={chap.duree}
            name={chap.id}>
            <Scene chapitre={chap} format={format} />
          </Sequence>
        );
      })}
      {VO_ACTIVE ? <SousTitres /> : <LignesEditoriales chapitres={chapitres} />}
      {MIX_DISPONIBLE ? <Audio src={staticFile(audioSrc)} /> : null}
    </AbsoluteFill>
  );
};
