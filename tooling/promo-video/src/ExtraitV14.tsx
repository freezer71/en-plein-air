/**
 * EXTRAIT V14 — preuve de 10 s (gate avant tout build complet).
 * Beats 4→6 du storyboard « en vrai » : le ciel tourne (rush réel) → l'alerte
 * consultée téléphone en main (rush réel + vraie UI incrustée sur l'écran) →
 * insert POV plein cadre pour la lisibilité → la décision et le départ au
 * couchant (rushes réels). Langage visuel du 9:16 : les rushes paysage passent
 * en bande cinéma sur papier, le produit vit dans la main.
 * Fenêtres de dérushage et coins d'écran mesurés sur bandes-contact et frames
 * grille — jamais supposés.
 */

import {
  AbsoluteFill,
  Audio,
  Easing,
  interpolate,
  OffthreadVideo,
  Sequence,
  staticFile,
  useCurrentFrame,
} from "remotion";
import { FPS } from "./durees";
import { ARCHIVO, FRAUNCES } from "./fontes";
import { CLAIR } from "./theme";

/** Découpage : coupes franches à 2,5 s / 4,3 s / 6,0 s / 8,0 s (mix calé dessus). */
const COUPES = {
  ciel: { debut: 0, duree: 75, src: "reel/ciel.mp4", depuisS: 2.8 },
  // Elle a le téléphone en main, l'alerte est à l'écran (UI incrustée).
  enMain: { debut: 75, duree: 54, src: "reel/consultation.mp4", depuisS: 0 },
  // Insert POV : la même UI, plein cadre, dans la continuité du timecode.
  alertePov: { debut: 129, duree: 51, src: "captures/orage.mp4", depuisS: 3.5 },
  decision: { debut: 180, duree: 60, src: "reel/decision.mp4", depuisS: 2.4 },
  couchant: { debut: 240, duree: 60, src: "reel/couchant.mp4", depuisS: 1.2 },
} as const;

/** L'UI qui tourne sur l'écran du téléphone pendant enMain (timecode 1,7→3,5 s). */
const UI_EN_MAIN = { src: "captures/orage.mp4", depuisS: 1.7 } as const;

/**
 * Calage de l'écran dans reel/consultation.mp4 (1080×1920, 24 fps) : centre,
 * rotation et long axe mesurés sur 5 frames grille (rush Pexels 4763827,
 * fenêtre 5,0→6,9 s). Dérive douce vers le bas-droit, échelle constante.
 */
const ECRAN_CLES = {
  frames: [0, 15, 30, 45, 54],
  cx: [598, 606, 612, 622, 632],
  cy: [996, 1026, 1046, 1060, 1070],
  rot: [43.5, 45, 45.5, 46.5, 46.5],
} as const;
/** Dimensions du quad écran (source 1080×1920) : long axe ≈ 613 px calé sur stills. */
const ECRAN_L = 282;
const ECRAN_H = Math.round((ECRAN_L * 2348) / 1080); // ratio de la capture → 565

/** Bande cinéma 1920×1080 posée pleine largeur : 1080 × 608. */
const BANDE_HAUTEUR = 608;
const BANDE_TOP = (1920 - BANDE_HAUTEUR) / 2 + 64; // légèrement sous le centre, l'air au texte

/** Rush paysage en bande, lente poussée pour garder la matière vivante. */
const Bande: React.FC<{ src: string; depuisS: number; duree: number }> = ({
  src,
  depuisS,
  duree,
}) => {
  const frame = useCurrentFrame();
  const echelle = interpolate(frame, [0, duree], [1.02, 1.07], {
    easing: Easing.inOut(Easing.ease),
  });
  return (
    <div
      style={{
        position: "absolute",
        top: BANDE_TOP,
        left: 0,
        width: 1080,
        height: BANDE_HAUTEUR,
        overflow: "hidden",
        borderTop: `1px solid ${CLAIR.contour}`,
        borderBottom: `1px solid ${CLAIR.contour}`,
      }}
    >
      <OffthreadVideo
        src={staticFile(src)}
        muted
        startFrom={Math.round(depuisS * FPS)}
        style={{
          width: 1080,
          height: BANDE_HAUTEUR,
          objectFit: "cover",
          transform: `scale(${echelle})`,
        }}
      />
    </div>
  );
};

/** Capture d'app plein cadre (1080×2348 recadrée), lente poussée. */
const UiPleinCadre: React.FC<{ src: string; depuisS: number; duree: number }> = ({
  src,
  depuisS,
  duree,
}) => {
  const frame = useCurrentFrame();
  const echelle = interpolate(frame, [0, duree], [1.0, 1.05], {
    easing: Easing.inOut(Easing.ease),
  });
  return (
    <AbsoluteFill style={{ backgroundColor: CLAIR.paper, overflow: "hidden" }}>
      <OffthreadVideo
        src={staticFile(src)}
        muted
        startFrom={Math.round(depuisS * FPS)}
        style={{
          position: "absolute",
          top: -320,
          left: 0,
          width: 1080,
          transform: `scale(${echelle})`,
        }}
      />
    </AbsoluteFill>
  );
};

/**
 * Le téléphone en main : rush plein cadre + vraie UI incrustée dans le quad
 * écran par transform rigide (position/rotation interpolées sur les clés
 * mesurées). Lueur d'écran en boxShadow — crédible au crépuscule, et elle
 * fond les bords du calage (pas de filter CSS, règle DA).
 */
const TelephoneEnMain: React.FC = () => {
  const frame = useCurrentFrame();
  const cles = ECRAN_CLES.frames as unknown as number[];
  const cx = interpolate(frame, cles, ECRAN_CLES.cx as unknown as number[], {
    extrapolateRight: "clamp",
  });
  const cy = interpolate(frame, cles, ECRAN_CLES.cy as unknown as number[], {
    extrapolateRight: "clamp",
  });
  const rot = interpolate(frame, cles, ECRAN_CLES.rot as unknown as number[], {
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill style={{ backgroundColor: CLAIR.paper, overflow: "hidden" }}>
      <OffthreadVideo
        src={staticFile(COUPES.enMain.src)}
        muted
        style={{ width: 1080, height: 1920, objectFit: "cover" }}
      />
      <div
        style={{
          position: "absolute",
          left: cx - ECRAN_L / 2,
          top: cy - ECRAN_H / 2,
          width: ECRAN_L,
          height: ECRAN_H,
          transform: `rotate(${rot}deg)`,
          borderRadius: 14,
          overflow: "hidden",
          boxShadow: "0 0 30px 8px rgba(198, 212, 238, 0.30)",
        }}
      >
        <OffthreadVideo
          src={staticFile(UI_EN_MAIN.src)}
          muted
          startFrom={Math.round(UI_EN_MAIN.depuisS * FPS)}
          style={{ width: ECRAN_L, height: ECRAN_H }}
        />
        {/* Voile d'intégration : reflet haut-gauche, ombre bas-droit. */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(115deg, rgba(255,255,255,0.10), rgba(255,255,255,0) 38%, rgba(0,0,0,0.20) 88%)",
          }}
        />
      </div>
    </AbsoluteFill>
  );
};

/** Ligne éditoriale au-dessus de la bande : entrée fondue + légère montée. */
const Ligne: React.FC<{ texte: string; duree: number }> = ({ texte, duree }) => {
  const frame = useCurrentFrame();
  const opacite = interpolate(frame, [0, 14, duree - 8, duree], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const montee = interpolate(frame, [0, 14], [14, 0], {
    easing: Easing.out(Easing.ease),
    extrapolateRight: "clamp",
  });
  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 84,
        width: 1080 - 168,
        height: BANDE_TOP - 36,
        display: "flex",
        flexDirection: "column",
        justifyContent: "flex-end",
        alignItems: "center",
        opacity: opacite,
        transform: `translateY(${montee}px)`,
      }}
    >
      <div
        style={{
          fontFamily: FRAUNCES,
          fontWeight: 600,
          fontSize: 66,
          lineHeight: 1.15,
          color: CLAIR.ink,
          textAlign: "center",
        }}
      >
        {texte}
      </div>
    </div>
  );
};

export const ExtraitV14: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: CLAIR.paper, fontFamily: ARCHIVO }}>
      <Sequence durationInFrames={COUPES.ciel.duree}>
        <Bande src={COUPES.ciel.src} depuisS={COUPES.ciel.depuisS} duree={COUPES.ciel.duree} />
        <Ligne texte="Le ciel tourne." duree={COUPES.ciel.duree} />
      </Sequence>

      <Sequence from={COUPES.enMain.debut} durationInFrames={COUPES.enMain.duree}>
        <TelephoneEnMain />
      </Sequence>

      <Sequence from={COUPES.alertePov.debut} durationInFrames={COUPES.alertePov.duree}>
        <UiPleinCadre
          src={COUPES.alertePov.src}
          depuisS={COUPES.alertePov.depuisS}
          duree={COUPES.alertePov.duree}
        />
      </Sequence>

      <Sequence from={COUPES.decision.debut} durationInFrames={COUPES.decision.duree}>
        <Bande
          src={COUPES.decision.src}
          depuisS={COUPES.decision.depuisS}
          duree={COUPES.decision.duree}
        />
      </Sequence>

      <Sequence from={COUPES.couchant.debut} durationInFrames={COUPES.couchant.duree}>
        <Bande
          src={COUPES.couchant.src}
          depuisS={COUPES.couchant.depuisS}
          duree={COUPES.couchant.duree}
        />
      </Sequence>

      {/* La ligne de décision couvre les deux derniers rushes, au-dessus des bandes. */}
      <Sequence from={COUPES.decision.debut} durationInFrames={120}>
        <Ligne texte="Ce soir, on dort plus bas." duree={120} />
      </Sequence>

      <Audio src={staticFile("audio/extrait-v14.m4a")} />
    </AbsoluteFill>
  );
};
