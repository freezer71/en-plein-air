import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { reperes, type Station } from "../durees";
import { PapierVivant } from "../fond/PapierVivant";
import { Ecran } from "../telephone/Ecran";
import { Telephone } from "../telephone/Telephone";
import { ajoute, derive, melange, type Pose } from "../telephone/poses";
import type { StationScene } from "./index";

/**
 * Le climax et la SEULE plongée dans l'écran : le voile monte, la caméra
 * pousse jusqu'à ce que la capture remplisse le cadre, secousse au
 * tonnerre. En 16:9 l'écran portrait remplit la hauteur, le papier voilé
 * garde les flancs. Timings relatifs aux repères ABSOLUS (station.debut).
 */
const DEPART: Pose = { x: 0, y: 0, echelle: 1, rotX: 5, rotY: -10, rotZ: 2 };

export const StationOrage: StationScene = ({ station, stations, format }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const r = reperes(stations);
  const tonnerre = r.tonnerre - station.debut;
  const pleinCadre = r.pleinCadre - station.debut;
  const largeur = width * (format === "9x16" ? 0.56 : 0.26);
  // Échelle plein cadre : l'écran couvre le cadre (95 % de la largeur de
  // coque = écran ; on vise la dimension limitante du format).
  const echellePlein =
    format === "9x16" ? (width / (largeur * 0.95)) * 1.02 : (height / (largeur * 0.95 * 2.16)) * 1.02;
  const PLEIN: Pose = { x: 0, y: 0, echelle: echellePlein, rotX: 0, rotY: 0, rotZ: 0 };

  const t = interpolate(frame, [tonnerre - 34, pleinCadre], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  // Secousse au tonnerre : décroissance sur ~20 frames, déterministe.
  const depuisTonnerre = frame - tonnerre;
  const force =
    depuisTonnerre >= 0 && depuisTonnerre < 20
      ? (1 - depuisTonnerre / 20) * 14
      : 0;
  const secousse = {
    x: Math.sin(depuisTonnerre * 2.1) * force,
    y: Math.cos(depuisTonnerre * 2.7) * force * 0.7,
    echelle: 1,
    rotX: 0,
    rotY: 0,
    rotZ: Math.sin(depuisTonnerre * 1.7) * force * 0.12,
  };
  const voile = interpolate(frame, [0, tonnerre], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const pose = ajoute(ajoute(melange(DEPART, PLEIN, t), derive(frame, 0.7 * (1 - t))), secousse);
  return (
    <>
      <PapierVivant ambiance="voile" progression={voile} />
      <Telephone pose={pose} largeur={largeur}>
        <Ecran src="captures/orage.mp4" depuisSeconde={0.5} />
      </Telephone>
    </>
  );
};
