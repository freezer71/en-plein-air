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
import type { Scene } from "./types";

/** Petit oiseau en vol : accent circonflexe dont les ailes battent. */
const Oiseau: React.FC<{ x: number; y: number; taille: number; frame: number }> = ({
  x,
  y,
  taille,
  frame,
}) => {
  const battement = 0.4 + 0.6 * Math.abs(Math.sin(frame / 3.2));
  return (
    <path
      d={`M ${-taille} 0 Q ${-taille * 0.5} ${-taille * battement} 0 0 Q ${
        taille * 0.5
      } ${-taille * battement} ${taille} 0`}
      transform={`translate(${x} ${y})`}
      stroke="#1e3a2b"
      strokeWidth={taille * 0.22}
      strokeLinecap="round"
      fill="none"
    />
  );
};

/**
 * CH1 — le HOOK. Nuit étoilée sur le massif : l'accroche « La montagne
 * appelle. » claque mot à mot dès la première seconde. Le ciel s'embrase
 * en accéléré, le soleil jaillit (flash + punch-in), des oiseaux passent —
 * coupe franche vers le premier carton. Pas d'histoire : l'app est la star,
 * la nature n'est que l'ouverture d'identité.
 */
export const S1Aube: Scene = ({ chapitre, format }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  // Nuit tenue pendant le titre, embrasement éclair, puis jour.
  const heure = interpolate(frame, [0, 20, 26, 46, chapitre.duree], [0.0, 0.03, 0.12, 0.38, 0.42], {
    extrapolateRight: "clamp",
  });

  const zl = format === "9x16" ? 0.97 : 0.75;

  // Flash doux quand le soleil crève l'horizon.
  const flash = interpolate(frame, [30, 37, 47], [0, 0.32, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // L'accroche : claque mot à mot, se dissout à l'embrasement.
  const MOTS = ["La", "montagne", "appelle."];
  const dissolution = interpolate(frame, [38, 52], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Vol d'oiseaux après le lever (traverse près du sommet).
  const oiseauX = interpolate(frame, [44, chapitre.duree], [-0.15, 1.05]);

  return (
    <AbsoluteFill>
      <Camera
        etapes={[
          { frame: 0, x: MONDE_L * 0.5, y: MONDE_H * 0.5, zoom: zl },
          { frame: 24, x: MONDE_L * 0.51, y: MONDE_H * 0.51, zoom: zl * 1.05 },
          // PUNCH vers le point où le soleil jaillit.
          { frame: 34, x: MONDE_L * 0.62, y: MONDE_H * 0.58, zoom: zl * 1.34 },
          // Zoom continu vers le sommet — coupe franche à la fin.
          { frame: chapitre.duree, x: MONDE_L * 0.54, y: MONDE_H * 0.46, zoom: zl * 1.5 },
        ]}>
        <Paysage heure={heure} frame={frame + chapitre.debut}>
          {/* Décor : le duo minuscule sur l'arête gauche, révélé par le jour. */}
          <div
            style={{
              position: "absolute",
              left: 760,
              top: MONDE_H - 490,
              display: "flex",
              alignItems: "flex-end",
              gap: 4,
              opacity: interpolate(frame, [30, 46], [0, 0.9], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              }),
            }}>
            <Randonneur qui="homme" pose="contemplation" hauteur={340} dephasage={9} />
            <div style={{ marginLeft: -88 }}>
              <Randonneur qui="femme" pose="contemplation" hauteur={325} />
            </div>
          </div>
        </Paysage>
      </Camera>

      {/* Flash chaud du lever de soleil (au-dessus de la caméra) */}
      {flash > 0.005 ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "radial-gradient(circle at 62% 55%, rgba(238,194,92,0.9) 0%, rgba(232,162,74,0.35) 45%, rgba(232,162,74,0) 75%)",
            opacity: flash,
          }}
        />
      ) : null}

      {/* Vol d'oiseaux après le lever */}
      {frame > 48 ? (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{ position: "absolute", inset: 0 }}
          aria-hidden>
          <Oiseau x={oiseauX * width} y={height * 0.3} taille={13} frame={frame} />
          <Oiseau x={(oiseauX - 0.05) * width} y={height * 0.34} taille={10} frame={frame + 2} />
          <Oiseau x={(oiseauX - 0.03) * width} y={height * 0.26} taille={8} frame={frame + 5} />
        </svg>
      ) : null}

      {/* L'ACCROCHE — typo géante qui claque sur la nuit */}
      {dissolution > 0.01 ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: format === "9x16" ? "flex-start" : "center",
            justifyContent: "center",
            paddingTop: format === "9x16" ? height * 0.2 : 0,
            opacity: dissolution,
            transform: `scale(${1 + (1 - dissolution) * 0.08})`,
          }}>
          <h1
            style={{
              margin: 0,
              fontFamily: FRAUNCES,
              fontWeight: 900,
              fontSize: format === "9x16" ? width * 0.155 : width * 0.075,
              lineHeight: 1.05,
              color: "#e9e6da",
              textAlign: "center",
              maxWidth: width * 0.9,
              textWrap: "balance",
            }}>
            {MOTS.map((mot, i) => {
              const ressort = spring({
                frame: frame - 3 - i * 4,
                fps,
                config: { damping: 12, stiffness: 230 },
              });
              return (
                <span
                  key={i}
                  style={{
                    display: "inline-block",
                    whiteSpace: "pre",
                    opacity: ressort,
                    transform: `scale(${1.4 - 0.4 * ressort}) translateY(${
                      (1 - ressort) * 22
                    }px)`,
                  }}>
                  {mot}
                  {i < MOTS.length - 1 ? " " : ""}
                </span>
              );
            })}
          </h1>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
