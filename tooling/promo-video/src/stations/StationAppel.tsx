import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { PapierVivant } from "../fond/PapierVivant";
import { Ecran } from "../telephone/Ecran";
import { Telephone } from "../telephone/Telephone";
import { ajoute, derive, melange, type Pose } from "../telephone/poses";
import type { StationScene } from "./index";

/** Poses d'entrée : hors cadre à droite, incliné → posé aux trois quarts. */
const ENTREE: Pose = { x: 620, y: 90, echelle: 0.92, rotX: 4, rotY: -26, rotZ: 7 };
const POSEE: Pose = { x: 40, y: 0, echelle: 1, rotX: 3, rotY: -9, rotZ: 1.5 };

export const StationAppel: StationScene = ({ station, format }) => {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();
  // Glissade d'entrée sur ~1,6 s, easing sorti doux — le plan reste ample.
  const t = interpolate(frame, [0, 48], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const pose = ajoute(melange(ENTREE, POSEE, t), derive(frame, 1.2));
  return (
    <>
      <PapierVivant />
      <Telephone pose={pose} largeur={width * (format === "9x16" ? 0.52 : 0.17)}>
        <Ecran src="captures/appel.mp4" depuisSeconde={0} />
      </Telephone>
    </>
  );
};
