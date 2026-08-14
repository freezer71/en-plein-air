import { OffthreadVideo, staticFile } from "remotion";
import { FPS } from "../durees";
import { CLAIR } from "../theme";

/**
 * L'écran du téléphone : une capture simulateur réelle (public/captures/),
 * muette — tout l'audio vient du mix. Sans `src`, aplat papier : permet de
 * monter les stations avant (ou sans) le tournage.
 */
export const Ecran: React.FC<{
  /** Chemin sous public/, ex. "captures/guider.mp4". */
  src?: string;
  /** Décalage de lecture dans le clip, en secondes. */
  depuisSeconde?: number;
}> = ({ src, depuisSeconde = 0 }) => {
  if (!src) {
    return <div style={{ width: "100%", height: "100%", background: CLAIR.paperSunken }} />;
  }
  return (
    <OffthreadVideo
      src={staticFile(src)}
      muted
      startFrom={Math.round(depuisSeconde * FPS)}
      style={{ width: "100%", height: "100%", objectFit: "cover" }}
    />
  );
};
