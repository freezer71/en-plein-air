import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { PapierVivant } from "../fond/PapierVivant";
import { Ecran } from "../telephone/Ecran";
import { Telephone } from "../telephone/Telephone";
import { ajoute, derive, type Pose } from "../telephone/poses";
import type { StationScene } from "./index";

const SOIR: Pose = { x: -50, y: 10, echelle: 1, rotX: 3, rotY: 16, rotZ: -2 };

/**
 * Sortie de plongée en coupe franche : soir doré, zones réglementaires.
 * Le caveat bivouac est porté par la LÉGENDE (sous-ligne, Task 5) — pas
 * de texte ici : il resterait sous la safe zone basse 9:16.
 */
export const StationBivouac: StationScene = ({ format }) => {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();
  const or = interpolate(frame, [0, 30], [0.4, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <>
      <PapierVivant ambiance="soir" progression={or} />
      <Telephone
        pose={ajoute(SOIR, derive(frame, 1))}
        largeur={width * (format === "9x16" ? 0.52 : 0.24)}>
        <Ecran src="captures/bivouac.mp4" depuisSeconde={0.5} />
      </Telephone>
    </>
  );
};
