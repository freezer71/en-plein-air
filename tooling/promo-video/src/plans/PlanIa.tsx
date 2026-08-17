import { OffthreadVideo, staticFile } from "remotion";
import { FPS } from "../durees";

/**
 * Un plan en prise de vues (IA ou capture) plein cadre : la vidéo porte
 * son propre mouvement, la scène ne fait que la cadrer en cover. AUCUN
 * useVideoConfig ici : le dimensionnement est 100 % relatif au parent
 * (prérequis de l'habillage 16:9 — le master y est rendu à l'échelle).
 */
export const PlanIa: React.FC<{
  /** Chemin sous public/, ex. "ia/foret.mp4". */
  src: string;
  /** Décalage de lecture dans le clip, en secondes. */
  depuisSeconde?: number;
}> = ({ src, depuisSeconde = 0 }) => (
  <OffthreadVideo
    src={staticFile(src)}
    muted
    startFrom={Math.round(depuisSeconde * FPS)}
    style={{ width: "100%", height: "100%", objectFit: "cover" }}
  />
);
