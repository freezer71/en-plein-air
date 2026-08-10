import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { CLAIR } from "../theme";
import { Contours } from "../ui/Contours";
import { PanneauOffline } from "../ui/Panneaux";
import type { Scene } from "./types";

/**
 * CH4 — hors-ligne, UI PLEIN CADRE : la fiche sentier remplit l'écran,
 * micro-travelling permanent (zoom lent + dérive), la bannière « Hors
 * ligne » claque. Aucun décor d'histoire : l'app est l'écran.
 */
export const S4HorsLigne: Scene = ({ chapitre, format }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();

  const entree = interpolate(frame, [4, 50], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  // Punch d'entrée puis Ken Burns : zoom continu très lent.
  const punch = interpolate(frame, [0, 9], [1.09, 1], {
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.2, 0.8, 0.3, 1),
  });
  const kenburns = 1 + (frame / chapitre.duree) * 0.05;
  const deriveY = interpolate(frame, [0, chapitre.duree], [8, -8]);

  // Le panneau (440 px) monté à l'échelle plein cadre.
  const echelle = ((format === "9x16" ? width * 0.96 : width * 0.46) / 440) * punch * kenburns;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: CLAIR.paper,
        alignItems: "center",
        justifyContent: "center",
      }}>
      <Contours couleur={CLAIR.inkFaint} opacite={0.16} epaisseur={1.2} />
      <div
        style={{
          transform: `translateY(${deriveY}px) scale(${echelle})`,
        }}>
        {/* Le duo GRAVIT le profil altimétrique de la fiche — le dénivelé
            devient leur terrain, hors ligne mais toujours guidés. */}
        <PanneauOffline
          entree={entree}
          marche={interpolate(frame, [44, chapitre.duree - 4], [0.04, 0.96], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })}
        />
      </div>
    </AbsoluteFill>
  );
};
