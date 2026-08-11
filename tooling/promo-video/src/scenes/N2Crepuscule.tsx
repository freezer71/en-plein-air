import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Camera } from "../camera/Camera";
import { Paysage, MONDE_H, MONDE_L } from "../nature/Paysage";
import { Randonneur } from "../personnage/Randonneuse";
import { VoileBlaze, voileEntree } from "../physique";
import type { Scene } from "./types";

/**
 * N2 — l'interlude crépuscule : le soleil glisse derrière la crête, le
 * ciel bascule vers l'encre, les étoiles s'allument. Respiration sans
 * texte ni VO — la musique seule. Enchaîne dans le noir vers le bivouac.
 */
export const N2Crepuscule: Scene = ({ chapitre, format }) => {
  const frame = useCurrentFrame();
  const heure = interpolate(frame, [0, chapitre.duree], [0.66, 0.97], {
    extrapolateRight: "clamp",
  });
  const zoomBase = format === "9x16" ? 1.1 : 0.8;
  return (
    <AbsoluteFill>
      <Camera
        etapes={[
          { frame: 0, x: MONDE_L * 0.6, y: MONDE_H * 0.55, zoom: zoomBase },
          { frame: chapitre.duree, x: MONDE_L * 0.55, y: MONDE_H * 0.42, zoom: zoomBase * 1.14 },
        ]}>
        <Paysage heure={heure} frame={frame + chapitre.debut}>
          {/* Décor : le duo de dos au pied des pics, face au soleil couchant. */}
          <div
            style={{
              position: "absolute",
              left: MONDE_L * 0.47,
              top: MONDE_H - 545,
              display: "flex",
              alignItems: "flex-end",
              opacity: 0.85,
            }}>
            <Randonneur qui="homme" pose="contemplation" hauteur={400} dephasage={9} />
            <div style={{ marginLeft: -104 }}>
              <Randonneur qui="femme" pose="contemplation" hauteur={380} />
            </div>
          </div>
        </Paysage>
      </Camera>
      {/* FIL ROUGE : on émerge du voile chaud — raccord avec le soleil de
          la carte météo idéale, qui « devient » ce soleil couchant. */}
      <VoileBlaze opacite={voileEntree(frame, 7)} />
    </AbsoluteFill>
  );
};
