import { Composition } from "remotion";
import { FPS, STATIONS_15, TOTAL_FRAMES, TOTAL_FRAMES_15 } from "./durees";
import { DIMENSIONS } from "./format";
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
      {/* Cut 15 s pour Reels/TikTok : appel écourté → orage → CTA. */}
      <Composition
        id="Promo-15s-9x16"
        component={PromoVideo}
        durationInFrames={TOTAL_FRAMES_15}
        fps={FPS}
        width={DIMENSIONS["9x16"].largeur}
        height={DIMENSIONS["9x16"].hauteur}
        defaultProps={{
          format: "9x16" as const,
          stations: STATIONS_15,
          audioSrc: "audio/mix-15.m4a",
        }}
      />
    </>
  );
};
