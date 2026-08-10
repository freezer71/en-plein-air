import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { DuoDecor } from "../personnage/DuoDecor";
import { CLAIR } from "../theme";
import { Contours } from "../ui/Contours";
import { PanneauMeteo } from "../ui/Panneaux";
import type { Scene } from "./types";

/**
 * CH5 — la météo du sentier. Le panneau des trois fenêtres occupe le
 * cadre ; la bonne fenêtre (Samedi — Idéal) s'allume d'un coup, léger
 * punch-in caméra au même moment.
 */
export const S5Meteo: Scene = ({ chapitre, format }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const entree = interpolate(frame, [4, 52], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const allumage = interpolate(frame, [62, 72], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  // Punch d'entrée + punch-in synchronisé sur l'allumage + Ken Burns.
  const punchEntree = interpolate(frame, [0, 9], [1.09, 1], {
    extrapolateRight: "clamp",
  });
  const punch = 1 + interpolate(frame, [62, 70, 92], [0, 0.055, 0.02], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const kenburns = 1 + (frame / chapitre.duree) * 0.045;
  const echelle =
    ((format === "9x16" ? width * 0.94 : width * 0.44) / 440) *
    punch *
    punchEntree *
    kenburns;
  return (
    <AbsoluteFill
      style={{
        backgroundColor: CLAIR.paper,
        alignItems: "center",
        justifyContent: "center",
        // Bande basse réservée à la ligne éditoriale.
        paddingBottom: format === "9x16" ? "8%" : 0,
      }}>
      <Contours couleur={CLAIR.inkFaint} opacite={0.16} epaisseur={1.2} />
      {/* Décor : le duo scrute le ciel… et dès que la fenêtre idéale
          s'allume (f72), il se met en route — le départ, décidé. */}
      <div
        style={{
          position: "absolute",
          bottom: -height * 0.004,
          right: interpolate(frame, [78, chapitre.duree], [width * 0.09, -width * 0.24], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          opacity: interpolate(frame, [8, 22], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          transform: `scaleX(${interpolate(frame, [72, 76, 80], [1, 0.12, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })})`,
          transformOrigin: "50% 100%",
        }}>
        <DuoDecor action={frame < 76 ? "scrute-ciel" : "marche"} hauteur={height * 0.085} opacite={0.55} />
      </div>
      <div style={{ transform: `scale(${echelle})` }}>
        <PanneauMeteo entree={entree} allumage={allumage} />
      </div>
    </AbsoluteFill>
  );
};
