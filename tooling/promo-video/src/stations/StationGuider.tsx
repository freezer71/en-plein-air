import { useCurrentFrame, useVideoConfig } from "remotion";
import { PapierVivant } from "../fond/PapierVivant";
import { Ecran } from "../telephone/Ecran";
import { Telephone } from "../telephone/Telephone";
import { ajoute, derive, type Pose } from "../telephone/poses";
import type { StationScene } from "./index";

/** À plat vu de haut : forte bascule X, le puck avance dans l'écran. */
const A_PLAT: Pose = { x: 0, y: 40, echelle: 1.12, rotX: 42, rotY: 0, rotZ: -9 };

export const StationGuider: StationScene = ({ format }) => {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();
  return (
    <>
      <PapierVivant />
      <Telephone
        pose={ajoute(A_PLAT, derive(frame, 0.8))}
        largeur={width * (format === "9x16" ? 0.6 : 0.27)}>
        <Ecran src="captures/guider.mp4" depuisSeconde={0.5} />
      </Telephone>
    </>
  );
};
