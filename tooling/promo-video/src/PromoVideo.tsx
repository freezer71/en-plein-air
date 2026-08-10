import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { LignesEditoriales } from "./cartons/LigneEditoriale";
import { SousTitres } from "./cartons/SousTitres";
import { CHAPITRES, VO_ACTIVE } from "./durees";
import type { Format } from "./format";
import { SOMBRE } from "./theme";
import { SCENES, ScenePlaceholder } from "./scenes";

/** Le mix (VO + musique) est masterisé hors Remotion par scripts/mixage.mjs. */
const MIX_DISPONIBLE = true;

/**
 * Le montage complet : chaque chapitre est une <Sequence> en coupe franche
 * (aucun chevauchement — l'alternance sombre/clair porte le rythme).
 * Les sous-titres cinétiques vivent en couche fixe au-dessus de tout.
 */
export const PromoVideo: React.FC<{ format: Format }> = ({ format }) => {
  return (
    <AbsoluteFill style={{ backgroundColor: SOMBRE.paper }}>
      {CHAPITRES.map((chap) => {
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
      {VO_ACTIVE ? <SousTitres /> : <LignesEditoriales />}
      {MIX_DISPONIBLE ? <Audio src={staticFile("audio/mix.m4a")} /> : null}
    </AbsoluteFill>
  );
};
