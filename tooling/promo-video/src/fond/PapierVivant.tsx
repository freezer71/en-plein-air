import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { CLAIR } from "../theme";

/**
 * Le décor de la V12 : papier chaud de la marque, grandes courbes de
 * niveau en filigrane qui dérivent très lentement — jamais figées.
 * `ambiance` pose la lumière du récit par touches (voile d'orage, soir
 * doré) sans changer d'univers ; `progression` la dose (0 → 1).
 * Pseudo-aléa SEEDÉ uniquement (déterministe au rendu).
 */

function bruit(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Une courbe de niveau : chemin SVG ondulé, généré une fois par graine. */
function courbe(graine: number, largeur: number, y: number): string {
  const pas = largeur / 6;
  let d = `M ${-pas} ${y + (bruit(graine) - 0.5) * 60}`;
  for (let i = 0; i <= 7; i += 1) {
    const cx = i * pas - pas / 2;
    const cy = y + (bruit(graine + i * 7.3) - 0.5) * 90;
    const px = i * pas;
    const py = y + (bruit(graine + i * 13.7) - 0.5) * 60;
    d += ` Q ${cx} ${cy} ${px} ${py}`;
  }
  return d;
}

const AMBIANCES = {
  jour: null,
  voile:
    "linear-gradient(180deg, rgba(90,100,112,0.34) 0%, rgba(90,100,112,0.10) 55%, rgba(90,100,112,0.22) 100%)",
  soir:
    "linear-gradient(120deg, rgba(243,217,164,0.42) 0%, rgba(232,182,120,0.26) 55%, rgba(120,90,40,0.18) 100%)",
} as const;

export const PapierVivant: React.FC<{
  ambiance?: keyof typeof AMBIANCES;
  progression?: number;
}> = ({ ambiance = "jour", progression = 1 }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const nbCourbes = 9;
  const teinte = AMBIANCES[ambiance];

  return (
    <AbsoluteFill style={{ backgroundColor: CLAIR.paper }}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: "absolute", inset: 0, opacity: 0.5 }}>
        {Array.from({ length: nbCourbes }, (_, i) => {
          // Dérive lente et déphasée par courbe : le papier respire.
          const dx = Math.sin(frame * 0.006 + i * 1.7) * 9;
          const dy = Math.cos(frame * 0.004 + i * 2.3) * 5;
          return (
            <path
              key={i}
              d={courbe(i * 31.7, width, ((i + 0.5) / nbCourbes) * height)}
              fill="none"
              stroke={CLAIR.contour}
              strokeWidth={i % 3 === 0 ? 2.4 : 1.4}
              transform={`translate(${dx} ${dy})`}
            />
          );
        })}
      </svg>
      {teinte ? (
        <AbsoluteFill
          style={{ background: teinte, opacity: Math.min(1, Math.max(0, progression)) }}
        />
      ) : null}
    </AbsoluteFill>
  );
};
