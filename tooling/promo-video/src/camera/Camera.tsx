import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";

/**
 * Caméra-travelling sur canvas géant — le cœur du langage visuel hérité :
 * les scènes sont dessinées en coordonnées « monde » (canvas de plusieurs
 * milliers de pixels) et la caméra s'y déplace par translate/scale.
 *
 * Le zoom est interpolé en LOG : un zoom linéaire paraît accélérer en fin de
 * course, le log garde une vitesse perçue constante. Aucun `filter` CSS ne
 * doit vivre sous cette caméra (perf de rendu).
 */

export interface EtapeCamera {
  /** Frame (relative à la séquence) où la caméra atteint cette étape. */
  frame: number;
  /** Point du monde visé au centre de l'écran. */
  x: number;
  y: number;
  /** Facteur d'agrandissement du monde. */
  zoom: number;
}

export const Camera: React.FC<{
  etapes: readonly EtapeCamera[];
  /** Easing appliqué à chaque segment (défaut : easeInOut doux). */
  easing?: (t: number) => number;
  children: React.ReactNode;
}> = ({ etapes, easing = Easing.bezier(0.33, 0, 0.18, 1), children }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();

  if (etapes.length === 0) {
    throw new Error("Camera : au moins une étape requise");
  }

  let x: number;
  let y: number;
  let zoom: number;
  const premiere = etapes[0]!;
  if (etapes.length === 1) {
    ({ x, y, zoom } = premiere);
  } else {
    const frames = etapes.map((e) => e.frame);
    const options = {
      easing,
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    } as const;
    x = interpolate(frame, frames, etapes.map((e) => e.x), options);
    y = interpolate(frame, frames, etapes.map((e) => e.y), options);
    zoom = Math.exp(
      interpolate(frame, frames, etapes.map((e) => Math.log(e.zoom)), options),
    );
  }

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        overflow: "hidden",
      }}>
      <div
        style={{
          position: "absolute",
          transformOrigin: "0 0",
          transform: `translate(${width / 2 - x * zoom}px, ${
            height / 2 - y * zoom
          }px) scale(${zoom})`,
        }}>
        {children}
      </div>
    </div>
  );
};
