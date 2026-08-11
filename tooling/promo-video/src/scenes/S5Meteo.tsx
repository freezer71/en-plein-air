import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { DuoDecor } from "../personnage/DuoDecor";
import {
  CLAQUE,
  LOURD,
  plongeeEntree,
  plongeeSortie,
  secousse,
  VoileBlaze,
  voileEntree,
  voileSortie,
} from "../physique";
import { CLAIR } from "../theme";
import { Contours } from "../ui/Contours";
import { PanneauMeteo } from "../ui/Panneaux";
import type { Scene } from "./types";

/**
 * CH5 — la météo du sentier. Les trois cartes-jours TOMBENT du haut avec
 * gravité ; à ALLUMAGE, la fenêtre idéale BONDIT (onde de choc dans le
 * panneau), la caméra fait un pas en avant et encaisse la secousse.
 * Un disque solaire géant en fond distingue la scène des autres.
 */
const ALLUMAGE = 62;

export const S5Meteo: Scene = ({ chapitre, format }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  // Entrée avec masse, puis pas en avant sur l'allumage.
  const pose = spring({ frame: frame - 1, fps, config: LOURD });
  const bond = spring({ frame: frame - ALLUMAGE, fps, config: CLAQUE });
  const punch = (1.13 - 0.13 * pose) * (1 + Math.max(0, Math.min(1, bond)) * 0.045);
  const kenburns = 1 + (frame / chapitre.duree) * 0.045;
  const sec = secousse(frame, ALLUMAGE + 4, 0.8);
  // Perspective : bascule d'entrée + dérive continue.
  const rotX = (1 - pose) * 30 + Math.cos(frame / 44) * 1.1;
  const rotY = Math.sin(frame / 37) * -1.7;

  // FIL ROUGE : émerge de la pastille du carton ; à la coupe, plonge vers
  // le soleil de la carte « Samedi — Idéal »… qui devient le soleil
  // couchant du crépuscule.
  const zoomFil = plongeeEntree(frame, 10, 2.6) * plongeeSortie(frame, chapitre.duree, 9, 3.4);
  const voileFil = Math.max(voileEntree(frame), voileSortie(frame, chapitre.duree));

  const echelle = ((format === "9x16" ? width * 0.94 : width * 0.44) / 440) * punch * kenburns;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: CLAIR.paper,
        alignItems: "center",
        justifyContent: "center",
        // Bande basse réservée à la ligne éditoriale.
        paddingBottom: format === "9x16" ? "8%" : 0,
        transformOrigin: "50% 42%",
        transform: `scale(${zoomFil})`,
      }}>
      {/* Disque solaire géant — l'identité de fond de la scène météo. */}
      <div
        style={{
          position: "absolute",
          width: width * 0.9,
          height: width * 0.9,
          borderRadius: "50%",
          backgroundColor: CLAIR.paperSunken,
          top: -width * 0.28,
          right: -width * 0.3,
          opacity: 0.55,
        }}
      />
      <Contours couleur={CLAIR.inkFaint} opacite={0.16} epaisseur={1.2} />
      {/* Décor : le duo scrute le ciel… et dès que la fenêtre idéale
          s'allume, il se met en route — le départ, décidé. */}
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
      <div style={{ perspective: 1100 }}>
        <div
          style={{
            transform: `translateY(${sec * 8}px) rotate(${sec * 0.4}deg) rotateX(${rotX}deg) rotateY(${rotY}deg) scale(${echelle})`,
          }}>
          <PanneauMeteo frame={frame} fps={fps} allumage={ALLUMAGE} />
        </div>
      </div>
      <VoileBlaze opacite={voileFil} />
    </AbsoluteFill>
  );
};
