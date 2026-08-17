import { AbsoluteFill, OffthreadVideo, interpolate, staticFile, useCurrentFrame } from "remotion";
import { PlanIa } from "./PlanIa";
import type { PlanScene } from "./index";

/**
 * Le plan signature : l'UI réelle du guidage (dénivelé en temps réel)
 * incrustée dans le téléphone tenu du clip IA. Calage MANUEL : keyframes
 * en fractions du cadre (cx, cy = centre de l'écran du téléphone ;
 * w = largeur de l'écran en fraction de la largeur du cadre ; rot en
 * degrés), interpolées linéairement — ajusté à l'image sur le clip
 * définitif (voir rapport T7 pour les mesures). REPLI (spec) : si le clip
 * bouge trop pour être calé, remplacer le corps par
 * `<PlanIa src="captures/guider.mp4" depuisSeconde={1}/>` (insert UI
 * classique) et le noter au rapport.
 */
interface Cle { f: number; cx: number; cy: number; w: number; rot: number }
const CALAGE: readonly Cle[] = [
  { f: 2, cx: 0.5134, cy: 0.518, w: 0.1546, rot: 0 },
  { f: 22, cx: 0.4593, cy: 0.5288, w: 0.1407, rot: 0 },
  { f: 45, cx: 0.425, cy: 0.5614, w: 0.1796, rot: 0 },
  { f: 67, cx: 0.3847, cy: 0.5546, w: 0.1583, rot: 0 },
  { f: 88, cx: 0.3421, cy: 0.5674, w: 0.1639, rot: 0 },
];

function cale(frame: number): Cle {
  const fs = CALAGE.map((c) => c.f);
  const lit = (sel: (c: Cle) => number) =>
    interpolate(frame, fs, CALAGE.map(sel), {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  return { f: frame, cx: lit((c) => c.cx), cy: lit((c) => c.cy), w: lit((c) => c.w), rot: lit((c) => c.rot) };
}

/** Ratio hauteur/largeur de l'écran incrusté (capture 1080×2348). */
const RATIO_ECRAN = 2348 / 1080;

/**
 * Décalage de lecture dans captures/guider.mp4, en frames (30 fps). Calé
 * (pas simplement 1,0 s) pour que la bascule Montée → Descente affichée
 * à l'écran (frame 138 de la capture, mesurée) tombe au milieu du plan :
 * preuve que le dénivelé change vraiment entre le début et la fin.
 */
const DEBUT_CAPTURE_FRAME = 88;

export const PlanSignature: PlanScene = () => {
  const frame = useCurrentFrame();
  const c = cale(frame);
  return (
    <AbsoluteFill>
      <PlanIa src="ia/signature.mp4" />
      <div
        style={{
          position: "absolute",
          left: `${(c.cx - c.w / 2) * 100}%`,
          top: `${c.cy * 100}%`,
          width: `${c.w * 100}%`,
          transform: `translateY(-50%) rotate(${c.rot}deg)`,
          aspectRatio: `1 / ${RATIO_ECRAN}`,
          borderRadius: "8% / 4%",
          overflow: "hidden",
          boxShadow: "0 0 24px rgba(0,0,0,0.35)",
        }}>
        <OffthreadVideo
          src={staticFile("captures/guider.mp4")}
          muted
          startFrom={DEBUT_CAPTURE_FRAME}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </div>
    </AbsoluteFill>
  );
};
