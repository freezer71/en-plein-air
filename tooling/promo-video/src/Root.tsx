import { Composition } from "remotion";
import { CHAPITRES_15, FPS, TOTAL_FRAMES, TOTAL_FRAMES_15 } from "./durees";
import { DIMENSIONS } from "./format";
import { EssaiPersonnage } from "./personnage/EssaiPersonnage";
import { PromoVideo } from "./PromoVideo";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="Promo-9x16"
        component={PromoVideo}
        durationInFrames={TOTAL_FRAMES}
        fps={FPS}
        width={DIMENSIONS["9x16"].largeur}
        height={DIMENSIONS["9x16"].hauteur}
        defaultProps={{ format: "9x16" as const }}
      />
      <Composition
        id="Promo-16x9"
        component={PromoVideo}
        durationInFrames={TOTAL_FRAMES}
        fps={FPS}
        width={DIMENSIONS["16x9"].largeur}
        height={DIMENSIONS["16x9"].hauteur}
        defaultProps={{ format: "16x9" as const }}
      />
      {/* Cut 15 s pour Reels/TikTok : hook → guidage → hors-ligne → CTA. */}
      <Composition
        id="Promo-15s-9x16"
        component={PromoVideo}
        durationInFrames={TOTAL_FRAMES_15}
        fps={FPS}
        width={DIMENSIONS["9x16"].largeur}
        height={DIMENSIONS["9x16"].hauteur}
        defaultProps={{
          format: "9x16" as const,
          chapitres: CHAPITRES_15,
          audioSrc: "audio/mix-15.m4a",
        }}
      />
      {/* Compo de travail : banc d'essai du personnage. */}
      <Composition
        id="Personnage"
        component={EssaiPersonnage}
        durationInFrames={120}
        fps={FPS}
        width={1920}
        height={720}
      />
    </>
  );
};
