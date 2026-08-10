import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { FRAUNCES } from "../fontes";
import type { Scene } from "../scenes/types";
import { SOMBRE } from "../theme";
import { Contours } from "../ui/Contours";

/**
 * Inter-titre encre plein écran — le battement sombre du montage.
 * Typo Fraunces géante qui claque mot à mot, pastille blaze, soulignement
 * qui fuse. Inséré en coupe franche, une action par carton.
 */
export const InterTitre: React.FC<{ titre: string }> = ({ titre }) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const mots = titre.split(" ");

  // Taille selon la longueur : les cartons courts claquent plus gros.
  const base = width / 1080;
  const taille =
    titre.length <= 26 ? 132 * base : titre.length <= 40 ? 104 * base : 86 * base;

  // La pastille blaze surgit en premier — l'accent avant la phrase.
  const pastille = spring({ frame, fps, config: { damping: 11, stiffness: 260 } });

  // Respiration : le carton grossit imperceptiblement jusqu'à la coupe.
  const derive = interpolate(frame, [0, 55], [1, 1.04]);

  // Le soulignement fuse une fois tous les mots posés.
  const departSoulignement = 4 + mots.length * 2 + 4;
  const soulignement = spring({
    frame: frame - departSoulignement,
    fps,
    config: { damping: 16, stiffness: 190 },
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: SOMBRE.paper,
        alignItems: "center",
        justifyContent: "center",
      }}>
      <Contours couleur={SOMBRE.inkFaint} opacite={0.14} epaisseur={1.4} />
      <div
        style={{
          transform: `scale(${derive})`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 44 * base,
          padding: 90 * base,
        }}>
        <div
          style={{
            width: 30 * base,
            height: 30 * base,
            borderRadius: "50%",
            backgroundColor: SOMBRE.blaze,
            transform: `scale(${pastille})`,
          }}
        />
        <h1
          style={{
            margin: 0,
            fontFamily: FRAUNCES,
            fontWeight: 900,
            fontSize: taille,
            lineHeight: 1.08,
            color: SOMBRE.ink,
            textAlign: "center",
            maxWidth: width * 0.86,
            textWrap: "balance",
          }}>
          {mots.map((mot, i) => {
            // Chaque mot claque avec 2 frames d'écart — rythme social.
            const ressort = spring({
              frame: frame - 4 - i * 2,
              fps,
              config: { damping: 13, stiffness: 240 },
            });
            return (
              <span
                key={i}
                style={{
                  display: "inline-block",
                  whiteSpace: "pre",
                  opacity: ressort,
                  transform: `scale(${1.35 - 0.35 * ressort}) translateY(${
                    (1 - ressort) * 18
                  }px)`,
                }}>
                {mot}
                {i < mots.length - 1 ? " " : ""}
              </span>
            );
          })}
        </h1>
        <div
          style={{
            height: 8 * base,
            width: 220 * base * soulignement,
            borderRadius: 4 * base,
            backgroundColor: SOMBRE.blaze,
            opacity: Math.min(1, soulignement * 1.4),
          }}
        />
      </div>
    </AbsoluteFill>
  );
};

/** Scène « carton » : lit le titre du chapitre. */
export const SceneCarton: Scene = ({ chapitre }) => {
  return <InterTitre titre={chapitre.titre ?? ""} />;
};
