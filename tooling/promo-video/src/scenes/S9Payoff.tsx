import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Camera } from "../camera/Camera";
import { FRAUNCES } from "../fontes";
import { Paysage, MONDE_H, MONDE_L } from "../nature/Paysage";
import { Randonneur } from "../personnage/Randonneuse";
import {
  Onde,
  plongeeSortie,
  secousse,
  VoileBlaze,
  voileEntree,
  voileSortie,
} from "../physique";
import { Oiseau } from "./S1Aube";
import type { Scene } from "./types";

// Silhouettes du soir : encre profonde + sacs blaze — le duo doit trancher
// sur la face éclairée du pic (les verts « jour » s'y fondaient).
const SILHOUETTE_ELLE = {
  corps: "#1b241e",
  corpsClair: "#243029",
  corpsFonce: "#141b16",
  sac: "#c0331b",
  accessoire: "#0f140f",
  ecran: "#fffdf6",
};
const SILHOUETTE_LUI = {
  corps: "#222e25",
  corpsClair: "#2b3a30",
  corpsFonce: "#1a231d",
  sac: "#c0331b",
  accessoire: "#0f140f",
  ecran: "#fffdf6",
};

/**
 * S9 — le PAYOFF : la boucle du hook se referme. Golden hour, le duo est
 * ARRIVÉ — au sommet, face au panorama, bien présent cette fois. Rappel
 * discret « La montagne appelle. », puis la réponse claque en géant :
 * « Répondez. » Plongée blaze de sortie vers le CTA.
 */
export const S9Payoff: Scene = ({ chapitre, format }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const vertical = format === "9x16";

  // Fin d'après-midi dorée qui glisse doucement vers le couchant.
  const heure = interpolate(frame, [0, chapitre.duree], [0.62, 0.72], {
    extrapolateRight: "clamp",
  });

  const zoomBase = vertical ? 1.05 : 0.8;

  // Le rappel murmure, la réponse CLAQUE (physique souple + secousse).
  const rappel = interpolate(frame, [10, 24], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const reponse = spring({
    frame: frame - 30,
    fps,
    config: { damping: 13, stiffness: 165 },
  });
  const sec = secousse(frame, 36, 0.7);

  // Oiseaux paisibles au-dessus des crêtes.
  const oiseauX = interpolate(frame, [0, chapitre.duree], [-0.1, 1.08]);

  // FIL ROUGE : on émerge de la pastille d'int4 ; à la coupe, plongée vers
  // le ciel doré — qui devient l'encre du CTA.
  const sortie = plongeeSortie(frame, chapitre.duree, 9, 3.2);
  const voile = Math.max(voileEntree(frame), voileSortie(frame, chapitre.duree));

  return (
    <AbsoluteFill
      style={{
        transformOrigin: "50% 40%",
        transform: `scale(${sortie}) translateY(${sec * 7}px)`,
      }}>
      <Camera
        etapes={[
          { frame: 0, x: MONDE_L * 0.51, y: 1050, zoom: zoomBase },
          // Lente poussée vers le duo — on les rejoint, on ne les dépasse pas.
          { frame: chapitre.duree, x: MONDE_L * 0.47, y: 1250, zoom: zoomBase * 1.26 },
        ]}>
        <Paysage heure={heure} frame={frame + chapitre.debut}>
          {/* Le duo, ARRIVÉ — sur la face éclairée, en silhouettes du soir. */}
          <div
            style={{
              position: "absolute",
              left: MONDE_L * 0.35,
              top: MONDE_H - 615,
              display: "flex",
              alignItems: "flex-end",
              opacity: 0.92,
            }}>
            <Randonneur
              qui="homme"
              pose="contemplation"
              hauteur={470}
              dephasage={9}
              couleurs={SILHOUETTE_LUI}
            />
            <div style={{ marginLeft: -120 }}>
              <Randonneur
                qui="femme"
                pose="contemplation"
                hauteur={445}
                couleurs={SILHOUETTE_ELLE}
              />
            </div>
          </div>
        </Paysage>
      </Camera>

      {/* Oiseaux en travers du ciel */}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: "absolute", inset: 0 }}
        aria-hidden>
        <Oiseau x={oiseauX * width} y={height * 0.22} taille={11} frame={frame} />
        <Oiseau x={(oiseauX - 0.06) * width} y={height * 0.26} taille={8} frame={frame + 3} />
      </svg>

      {/* La boucle se referme : rappel discret, réponse géante. */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "flex-start",
          paddingTop: vertical ? height * 0.17 : height * 0.14,
          gap: vertical ? height * 0.016 : height * 0.02,
        }}>
        <p
          style={{
            margin: 0,
            fontFamily: FRAUNCES,
            fontWeight: 600,
            fontSize: vertical ? width * 0.055 : width * 0.028,
            color: "#1e3a2b",
            opacity: rappel * 0.85,
            transform: `translateY(${(1 - rappel) * 14}px)`,
          }}>
          La montagne appelle.
        </p>
        <div style={{ position: "relative" }}>
          <Onde
            frame={frame}
            depart={34}
            couleur="rgba(192,51,27,0.5)"
            taille={width * (vertical ? 0.9 : 0.44)}
            epaisseur={4}
          />
          <h1
            style={{
              margin: 0,
              fontFamily: FRAUNCES,
              fontWeight: 900,
              fontSize: vertical ? width * 0.17 : width * 0.085,
              lineHeight: 1,
              color: "#1e3a2b",
              opacity: reponse,
              transform: `scale(${1.3 - 0.3 * reponse}) translateY(${
                (1 - reponse) * 24
              }px)`,
            }}>
            Répondez.
          </h1>
        </div>
      </div>

      <VoileBlaze opacite={voile} />
    </AbsoluteFill>
  );
};
