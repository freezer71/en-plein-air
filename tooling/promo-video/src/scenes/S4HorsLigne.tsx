import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  LOURD,
  plongeeEntree,
  plongeeSortie,
  secousse,
  VoileBlaze,
  voileEntree,
  voileSortie,
} from "../physique";
import { CLAIR, SOMBRE } from "../theme";
import { Contours } from "../ui/Contours";
import { PanneauOffline } from "../ui/Panneaux";
import type { Scene } from "./types";

/**
 * CH4 — hors-ligne, UI PLEIN CADRE. On émerge de la plongée blaze, la
 * fiche BASCULE en 3D (perspective) pour se poser face caméra. LA COUPURE
 * est jouée à `COUPURE` : jitter + voile + flicker + secousse caméra, la
 * bannière « Hors ligne » claque. Replongée blaze vers le carton suivant.
 */
const COUPURE = 30;

export const S4HorsLigne: Scene = ({ chapitre, format }) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();

  // Entrée avec masse : le panneau se pose depuis une bascule 3D.
  const pose = spring({ frame: frame - 1, fps, config: LOURD });
  const punch = 1.14 - 0.14 * pose;
  const kenburns = 1 + (frame / chapitre.duree) * 0.05;
  const deriveY = interpolate(frame, [0, chapitre.duree], [8, -8]);
  // Perspective : bascule d'entrée + dérive continue (jamais figé).
  const rotX = (1 - pose) * 32 + Math.cos(frame / 41) * 1.2;
  const rotY = Math.sin(frame / 34) * 1.8;

  // La coupure : jitter horizontal pseudo-aléatoire + flicker + secousse.
  const gl = frame - COUPURE;
  const enGlitch = gl >= 0 && gl < 7;
  const jitterX = enGlitch ? Math.sin(frame * 53.7) * 10 * (1 - gl / 7) : 0;
  const flicker = enGlitch && frame % 2 === 0 ? 0.8 : 1;
  const voileCoupure = gl === 0 || gl === 1 ? 0.16 : enGlitch ? 0.06 : 0;
  const sec = secousse(frame, COUPURE, 0.9);

  // FIL ROUGE : émerge de la pastille du carton, replonge vers le suivant.
  const zoomFil = plongeeEntree(frame, 10, 2.6) * plongeeSortie(frame, chapitre.duree);
  const voileFil = Math.max(voileEntree(frame), voileSortie(frame, chapitre.duree));

  const echelle = ((format === "9x16" ? width * 0.96 : width * 0.46) / 440) * punch * kenburns;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: CLAIR.paper,
        alignItems: "center",
        justifyContent: "center",
        transform: `scale(${zoomFil})`,
      }}>
      <Contours couleur={CLAIR.inkFaint} opacite={0.16} epaisseur={1.2} />
      <div style={{ perspective: 1100 }}>
        <div
          style={{
            opacity: flicker,
            transform: `translate(${jitterX}px, ${deriveY + sec * 8}px) rotate(${
              sec * 0.5
            }deg) rotateX(${rotX}deg) rotateY(${rotY}deg) scale(${echelle})`,
          }}>
          {/* Le duo GRAVIT le profil altimétrique de la fiche — le dénivelé
              devient leur terrain, hors ligne mais toujours guidés. */}
          <PanneauOffline
            frame={frame}
            fps={fps}
            coupure={COUPURE}
            marche={interpolate(frame, [44, chapitre.duree - 4], [0.04, 0.96], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            })}
          />
        </div>
      </div>
      {/* Voile de la coupure — l'écran encaisse le coup. */}
      {voileCoupure > 0 ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: SOMBRE.paper,
            opacity: voileCoupure,
            pointerEvents: "none",
          }}
        />
      ) : null}
      <VoileBlaze opacite={voileFil} />
    </AbsoluteFill>
  );
};
