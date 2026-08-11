import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { DuoDecor, type ActionDuo } from "../personnage/DuoDecor";
import {
  LOURD,
  plongeeSortie,
  secousses,
  VoileBlaze,
  voileSortie,
} from "../physique";
import { CLAIR } from "../theme";
import { Contours } from "../ui/Contours";
import { PanneauChecklist, PanneauEtapes, PanneauGpx } from "../ui/Panneaux";
import type { Scene } from "./types";

/**
 * CH7 — les bonus au matin : trois mini-panneaux (étapes multi-jours,
 * checklist, GPX) enchaînés par WHIP-PANS latéraux — étirement horizontal
 * (flou de filé sans filter) + ROTATION pendant le fouet, puis SECOUSSE
 * caméra à chaque atterrissage : la caméra a une masse. Chaque panneau
 * entre différemment (cascade claquée, tampons, chute GPX).
 */
export const S7Bonus: Scene = ({ chapitre, format }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const duree = chapitre.duree;

  // Trois panneaux répartis, deux whips de 8 frames entre eux.
  const tiers = Math.floor((duree - 16) / 3);
  const whip1 = tiers;
  const whip2 = tiers * 2 + 8;
  const WHIP = 9;

  // Position caméra : 0, 1, 2 (index de panneau), interpolée vite.
  const position = interpolate(
    frame,
    [0, whip1, whip1 + WHIP, whip2, whip2 + WHIP, duree],
    [0, 0, 1, 1, 2, 2],
    {
      easing: Easing.bezier(0.7, 0, 0.3, 1),
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    },
  );
  // Vitesse du whip → étirement horizontal + inclinaison de la caméra.
  const enWhip =
    (frame > whip1 - 1 && frame < whip1 + WHIP + 1) ||
    (frame > whip2 - 1 && frame < whip2 + WHIP + 1);
  const local = enWhip
    ? Math.abs(Math.sin(((position % 1) || 0) * Math.PI))
    : 0;
  const etirement = 1 + local * 0.35;
  const rotation = -local * 2.4;
  // La caméra ENCAISSE chaque arrivée de panneau.
  const sec = secousses(frame, [whip1 + WHIP + 1, whip2 + WHIP + 1], 0.75);

  // Frames d'arrivée locales de chaque panneau (les entrées repartent là).
  const arrivees = [0, whip1 + WHIP - 4, whip2 + WHIP - 4] as const;

  // Plein cadre + Ken Burns discret par panneau.
  const kenburns = 1 + ((frame % Math.max(1, tiers)) / Math.max(1, tiers)) * 0.04;
  const echelle = ((format === "9x16" ? width * 0.94 : width * 0.42) / 440) * kenburns;

  const panneaux = [
    // Le duo gravit le profil des trois jours pendant le premier panneau.
    <PanneauEtapes
      key="etapes"
      frame={frame - arrivees[0]}
      fps={fps}
      marche={interpolate(frame, [16, whip1], [0.03, 0.95], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })}
    />,
    <PanneauChecklist key="check" frame={frame - arrivees[1]} fps={fps} />,
    <PanneauGpx key="gpx" frame={frame - arrivees[2]} fps={fps} />,
  ];

  // FIL ROUGE : replongée blaze vers le dernier carton à la coupe.
  const zoomFil = plongeeSortie(frame, duree);
  const voileFil = voileSortie(frame, duree);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: CLAIR.paper,
        overflow: "hidden",
        transform: `scale(${zoomFil})`,
      }}>
      <Contours couleur={CLAIR.inkFaint} opacite={0.16} epaisseur={1.2} />
      {/* Décor : le duo change d'action à chaque panneau (les coupes des
          whips masquent la téléportation) — sur le panneau étapes ils sont
          DANS le profil (cf. PanneauEtapes), puis arrêtés pour l'inventaire
          du sac pendant la checklist, elle consulte le téléphone pour le GPX. */}
      {(() => {
        const panneau = frame < whip1 + WHIP / 2 ? 0 : frame < whip2 + WHIP / 2 ? 1 : 2;
        if (panneau === 0) return null;
        const action: ActionDuo = panneau === 1 ? "inventaire" : "consulte";
        const gauche = panneau === 1 ? width * 0.6 : width * 0.12;
        return (
          <div style={{ position: "absolute", bottom: -height * 0.004, left: gauche }}>
            <DuoDecor action={action} hauteur={height * 0.085} opacite={0.55} />
          </div>
        );
      })()}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          transform: `translate(${-position * width}px, ${sec * 8}px) scaleX(${etirement}) rotate(${
            rotation + sec * 0.4
          }deg)`,
          transformOrigin: `${(position + 0.5) * width}px 50%`,
        }}>
        {panneaux.map((panneau, i) => {
          // Chaque panneau BASCULE en 3D pour se poser face caméra à son
          // arrivée, puis dérive légèrement — jamais figé.
          const posePanneau = spring({
            frame: frame - arrivees[i]! - 1,
            fps,
            config: LOURD,
          });
          const rotX = (1 - posePanneau) * 30 + Math.cos((frame + i * 13) / 42) * 1.1;
          const rotY = Math.sin((frame + i * 17) / 36) * (i % 2 ? -1.7 : 1.7);
          return (
            <div
              key={i}
              style={{
                width,
                height,
                flexShrink: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                perspective: 1100,
                // Bande basse réservée aux sous-titres.
                paddingBottom: format === "9x16" ? height * 0.13 : 0,
              }}>
              <div
                style={{
                  transform: `rotateX(${rotX}deg) rotateY(${rotY}deg) scale(${echelle})`,
                }}>
                {panneau}
              </div>
            </div>
          );
        })}
      </div>
      <VoileBlaze opacite={voileFil} />
    </AbsoluteFill>
  );
};
