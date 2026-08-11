import { useCurrentFrame } from "remotion";

/**
 * Courbes de niveau en filigrane — la texture signature du site
 * (.bg-contours de globals.css), redessinée en SVG plein cadre.
 * Le filigrane DÉRIVE lentement : le papier respire, il n'est jamais figé.
 */

const COURBES = [
  "M-30 330c70-40 90-120 170-130s130 40 200 10 90-90 110-90",
  "M-30 365c80-45 105-135 185-145s140 45 205 15 90-95 90-95",
  "M-30 295c60-35 80-105 155-115s125 35 195 5 100-85 130-85",
  "M-30 260c55-30 75-95 145-105s115 30 185 0 105-80 150-80",
  "M-30 225c50-28 70-85 135-95s110 28 175-5 110-75 170-75",
];

export const Contours: React.FC<{
  couleur: string;
  opacite?: number;
  epaisseur?: number;
}> = ({ couleur, opacite = 0.16, epaisseur = 1.1 }) => {
  const frame = useCurrentFrame();
  return (
    <svg
      viewBox="0 0 420 420"
      preserveAspectRatio="xMidYMid slice"
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
      aria-hidden>
      <g
        fill="none"
        stroke={couleur}
        strokeOpacity={opacite}
        strokeWidth={epaisseur}
        transform={`translate(${Math.sin(frame / 110) * 7} ${
          Math.cos(frame / 140) * 5
        })`}>
        {COURBES.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  );
};
