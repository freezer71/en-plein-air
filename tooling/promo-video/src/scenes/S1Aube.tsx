import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Camera } from "../camera/Camera";
import { beatsAube } from "../durees";
import { FRAUNCES } from "../fontes";
import { Paysage, MONDE_H, MONDE_L } from "../nature/Paysage";
import { Randonneur } from "../personnage/Randonneuse";
import {
  Onde,
  plongeeSortie,
  secousse,
  secousses,
  VoileBlaze,
  voileSortie,
} from "../physique";
import type { Scene } from "./types";

/** Petit oiseau en vol : accent circonflexe dont les ailes battent. */
export const Oiseau: React.FC<{ x: number; y: number; taille: number; frame: number }> = ({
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

/** Envolée d'oiseaux dispersés par le lever (depuis le soleil). */
const ENVOL = [
  { vx: -0.009, vy: -0.0045, taille: 21, retard: 0 },
  { vx: -0.0065, vy: -0.006, taille: 17, retard: 3 },
  { vx: 0.007, vy: -0.005, taille: 15, retard: 5 },
  { vx: -0.004, vy: -0.007, taille: 12, retard: 8 },
];

/**
 * CH1 — le HOOK, deux temps qui respirent :
 *  1. NUIT TENUE : « La montagne appelle. » se pose mot à mot (un thump
 *     sourd par mot) puis RESTE lisible — la promesse s'installe ;
 *  2. le LEVER : riser → le soleil crève l'horizon (boom, flash, double
 *     onde, oiseaux dispersés, duo révélé au sommet) — l'appel devient
 *     image, la musique éclot. Plongée blaze de sortie vers la réponse :
 *     l'app. Les beats viennent de beatsAube(duree), partagés avec le mix.
 */
export const S1Aube: Scene = ({ chapitre, format }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const { mots: BEATS, lever } = beatsAube(chapitre.duree);

  // Nuit tenue pendant le titre, ignition au lever, puis jour. La frame 0
  // part à 0,05 (lueur d'horizon) : la vignette du feed doit se lire.
  const heure = interpolate(
    frame,
    [0, lever - 2, lever + 8, lever + 16, chapitre.duree],
    [0.05, 0.09, 0.3, 0.38, 0.42],
    { extrapolateRight: "clamp" },
  );

  const zl = format === "9x16" ? 0.97 : 0.75;

  // Flash franc quand le soleil crève l'horizon.
  const flash = interpolate(frame, [lever, lever + 8, lever + 18], [0, 0.5, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // L'accroche : se pose mot à mot, tient, se dissout dans la lumière.
  const MOTS = ["La", "montagne", "appelle."];
  const dissolution = interpolate(frame, [lever + 6, lever + 22], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Le monde encaisse le lever ; le titre, chaque mot qui se pose.
  const secLever = secousse(frame, lever, 1.2);
  const secMots = secousses(frame, BEATS.map((b) => b + 2), 0.5);

  // FIL ROUGE : à la coupe, la scène PLONGE dans le soleil — qui devient
  // la pastille blaze du carton suivant.
  const sortie = plongeeSortie(frame, chapitre.duree, 9, 3.6);

  return (
    <AbsoluteFill
      style={{
        transformOrigin: "62% 55%",
        transform: `scale(${sortie}) translateY(${secLever * 8}px)`,
      }}>
      <Camera
        etapes={[
          { frame: 0, x: MONDE_L * 0.5, y: MONDE_H * 0.5, zoom: zl },
          // Dérive lente pendant que le titre tient — la nuit respire.
          { frame: lever - 8, x: MONDE_L * 0.51, y: MONDE_H * 0.51, zoom: zl * 1.06 },
          // PUNCH vers le point où le soleil jaillit.
          { frame: lever + 6, x: MONDE_L * 0.62, y: MONDE_H * 0.58, zoom: zl * 1.34 },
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
              opacity: interpolate(frame, [lever, lever + 16], [0, 0.9], {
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

      {/* Wordmark discret dès la frame 0 — la vignette du feed est brandée.
          S'efface à l'embrasement : il n'a servi qu'à la miniature. */}
      <div
        style={{
          position: "absolute",
          top: format === "9x16" ? height * 0.09 : height * 0.07,
          width: "100%",
          textAlign: "center",
          fontFamily: FRAUNCES,
          fontWeight: 700,
          fontSize: format === "9x16" ? width * 0.045 : width * 0.021,
          letterSpacing: "0.04em",
          color: "#e9e6da",
          opacity:
            0.9 *
            interpolate(frame, [lever - 4, lever + 10], [1, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
        }}>
        En Plein Air
      </div>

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

      {/* Double onde de choc du lever — le soleil frappe, l'écran le propage. */}
      <div style={{ position: "absolute", left: "62%", top: "55%" }}>
        <Onde
          frame={frame}
          depart={lever}
          couleur="rgba(238,194,92,0.85)"
          taille={width * 0.95}
          epaisseur={6}
          duree={26}
        />
        <Onde
          frame={frame}
          depart={lever + 4}
          couleur="rgba(238,194,92,0.55)"
          taille={width * 1.35}
          epaisseur={4}
          duree={30}
        />
      </div>

      {/* Le lever disperse les oiseaux depuis le soleil */}
      {frame > lever + 2 ? (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{ position: "absolute", inset: 0 }}
          aria-hidden>
          {ENVOL.map((o, i) => {
            const t = frame - (lever + 2) - o.retard;
            if (t <= 0) return null;
            return (
              <Oiseau
                key={i}
                x={(0.62 + o.vx * t) * width}
                y={(0.53 + o.vy * t + Math.sin(t / 7 + i) * 0.008) * height}
                taille={o.taille}
                frame={frame + i * 2}
              />
            );
          })}
        </svg>
      ) : null}

      {/* L'ACCROCHE — typo géante qui se pose sur la nuit, puis TIENT */}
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
            transform: `scale(${1 + (1 - dissolution) * 0.08}) translateY(${
              secMots * 7
            }px) rotate(${secMots * 0.3}deg)`,
          }}>
          <h1
            style={{
              margin: 0,
              fontFamily: FRAUNCES,
              fontWeight: 900,
              fontSize: format === "9x16" ? width * 0.185 : width * 0.085,
              lineHeight: 1.02,
              color: "#e9e6da",
              textAlign: "center",
              maxWidth: width * 0.9,
              textWrap: "balance",
            }}>
            {MOTS.map((mot, i) => {
              const ressort = spring({
                frame: frame - (BEATS[i] ?? 0),
                fps,
                config: { damping: 13, stiffness: 170 },
              });
              return (
                <span
                  key={i}
                  style={{
                    display: "inline-block",
                    whiteSpace: "pre",
                    opacity: ressort,
                    transform: `scale(${1.45 - 0.45 * ressort}) translateY(${
                      (1 - ressort) * 26
                    }px) rotate(${(1 - ressort) * (i % 2 ? -2 : 2)}deg)`,
                  }}>
                  {mot}
                  {i < MOTS.length - 1 ? " " : ""}
                </span>
              );
            })}
          </h1>
        </div>
      ) : null}
      <VoileBlaze opacite={voileSortie(frame, chapitre.duree)} />
    </AbsoluteFill>
  );
};
