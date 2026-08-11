import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { FRAUNCES } from "../fontes";
import {
  Onde,
  plongeeEntree,
  plongeeSortie,
  secousses,
  VoileBlaze,
  voileEntree,
  voileSortie,
} from "../physique";
import type { Scene } from "../scenes/types";
import { SOMBRE } from "../theme";
import { Contours } from "../ui/Contours";

/**
 * Inter-titre encre plein écran — et PORTAIL du fil rouge blaze : la
 * pastille arrive PLEIN ÉCRAN (on sort de la plongée de la scène
 * précédente) et rétrécit jusqu'à sa place ; à la fin, le carton entier
 * replonge dedans vers la scène suivante. Entre les deux, la typo Fraunces
 * claque mot à mot et le carton encaisse chaque mot.
 */
export const InterTitre: React.FC<{ titre: string; duree?: number }> = ({
  titre,
  duree,
}) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const mots = titre.split(" ");

  // Taille selon la longueur : les cartons courts claquent plus gros.
  const base = width / 1080;
  const taille =
    titre.length <= 26 ? 132 * base : titre.length <= 40 ? 104 * base : 86 * base;

  // LA PLONGÉE : la pastille émerge du voile en couvrant tout l'écran,
  // puis rétrécit (échelle log) jusqu'à n'être plus que l'accent.
  const arrivee = plongeeEntree(frame, 12, 64);
  const sortie = duree ? plongeeSortie(frame, duree, 8, 3.4) : 1;
  const voile = Math.max(voileEntree(frame, 4), duree ? voileSortie(frame, duree) : 0);

  // Respiration : le carton grossit imperceptiblement jusqu'à la coupe.
  const derive = interpolate(frame, [0, 55], [1, 1.04]);

  // Chaque mot qui atterrit secoue le carton entier — le poids du texte.
  const impacts = mots.map((_, i) => 15 + i * 2);
  const sec = secousses(frame, impacts, 0.45);

  // Le soulignement fuse une fois tous les mots posés (et dépasse un peu).
  const departSoulignement = 10 + mots.length * 2 + 4;
  const soulignement = spring({
    frame: frame - departSoulignement,
    fps,
    config: { damping: 10, stiffness: 240 },
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: SOMBRE.paper,
        alignItems: "center",
        justifyContent: "center",
        // La replongée vise la pastille, en haut de la colonne.
        transformOrigin: "50% 38%",
        transform: `scale(${sortie})`,
      }}>
      <Contours couleur={SOMBRE.inkFaint} opacite={0.14} epaisseur={1.4} />
      <div
        style={{
          transform: `scale(${derive}) translateY(${sec * 7}px) rotate(${sec * 0.35}deg)`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 44 * base,
          padding: 90 * base,
        }}>
        <div style={{ position: "relative" }}>
          <Onde
            frame={frame}
            depart={12}
            couleur={SOMBRE.blaze}
            taille={340 * base}
            epaisseur={3 * base}
          />
          <div
            style={{
              width: 30 * base,
              height: 30 * base,
              borderRadius: "50%",
              backgroundColor: SOMBRE.blaze,
              transform: `scale(${arrivee})`,
            }}
          />
        </div>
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
              frame: frame - 10 - i * 2,
              fps,
              config: { damping: 14, stiffness: 200 },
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
                  }px) rotate(${(1 - ressort) * -4}deg)`,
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
            width: 220 * base * Math.max(0, soulignement),
            borderRadius: 4 * base,
            backgroundColor: SOMBRE.blaze,
            opacity: Math.min(1, soulignement * 1.4),
          }}
        />
      </div>
      <VoileBlaze opacite={voile} />
    </AbsoluteFill>
  );
};

/** Scène « carton » : lit le titre et la durée du chapitre. */
export const SceneCarton: Scene = ({ chapitre }) => {
  return <InterTitre titre={chapitre.titre ?? ""} duree={chapitre.duree} />;
};
