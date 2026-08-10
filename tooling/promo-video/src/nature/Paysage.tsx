import { interpolate } from "remotion";
import { CielEtoile } from "./CielEtoile";
import { Soleil } from "./Soleil";

/**
 * Paysage de montagne recomposé — le langage du logo epa-mark étendu en
 * canvas large : pics en polygones (deux faces par arête), neige, nuages
 * ronds, courbes de niveau en filigrane. Dessiné en coordonnées « monde »
 * (2600×1600), pensé pour vivre sous la Camera.
 *
 * `heure` pilote l'ambiance : 0 = nuit d'encre, 0.5 = jour, 1 = nuit.
 * Toutes les couleurs sont interpolées ici, une seule source de vérité.
 */

export const MONDE_L = 2600;
export const MONDE_H = 2000;
/** Décalage vertical des éléments fixes (le ciel a gagné 400 px en haut). */
const DY = 400;

/** Interpole une couleur hexadécimale entre étapes. */
export function melange(
  t: number,
  arrets: readonly number[],
  couleurs: readonly string[],
): string {
  const composante = (canal: number) =>
    Math.round(
      interpolate(
        t,
        arrets as number[],
        couleurs.map((c) => parseInt(c.slice(1 + canal * 2, 3 + canal * 2), 16)),
        { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
      ),
    );
  const hex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${hex(composante(0))}${hex(composante(1))}${hex(composante(2))}`;
}

export interface AmbianceCiel {
  ciel: string;
  cielHaut: string;
  picFonce: string;
  picClair: string;
  picArriere: string;
  neige: string;
  nuage: string;
  contour: string;
  /** 0 → 1 : visibilité des étoiles. */
  etoiles: number;
  /** Position verticale du soleil (fraction de MONDE_H, 1 = sous l'horizon). */
  soleilY: number;
  soleil: string;
}

/** Ambiance dérivée de l'heure (0 aube noire → 0.5 midi → 1 nuit). */
export function ambiance(heure: number): AmbianceCiel {
  const ARRETS = [0, 0.18, 0.35, 0.62, 0.78, 1] as const;
  return {
    ciel: melange(heure, ARRETS, [
      "#131a15",
      "#c96f42",
      "#f6f3ea",
      "#f6f3ea",
      "#c96f42",
      "#131a15",
    ]),
    cielHaut: melange(heure, ARRETS, [
      "#0d120f",
      "#8a4a33",
      "#ede8da",
      "#ede8da",
      "#7d4530",
      "#0d120f",
    ]),
    picFonce: melange(heure, ARRETS, [
      "#0d120f",
      "#22301f",
      "#1e3a2b",
      "#1e3a2b",
      "#22301f",
      "#0d120f",
    ]),
    picClair: melange(heure, ARRETS, [
      "#131a15",
      "#3a4a33",
      "#2e5b45",
      "#2e5b45",
      "#3a4a33",
      "#131a15",
    ]),
    picArriere: melange(heure, ARRETS, [
      "#1b241e",
      "#4a5642",
      "#3f6150",
      "#3f6150",
      "#4a5642",
      "#1b241e",
    ]),
    neige: melange(heure, ARRETS, [
      "#2a332c",
      "#f0c9a8",
      "#fffdf6",
      "#fffdf6",
      "#f0c9a8",
      "#2a332c",
    ]),
    nuage: melange(heure, ARRETS, [
      "#1b241e",
      "#e8b28a",
      "#fffdf6",
      "#fffdf6",
      "#e8b28a",
      "#1b241e",
    ]),
    contour: melange(heure, ARRETS, [
      "#6d7a71",
      "#9a8a78",
      "#8a9a90",
      "#8a9a90",
      "#9a8a78",
      "#6d7a71",
    ]),
    etoiles: interpolate(heure, [0, 0.14, 0.8, 1], [1, 0, 0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }),
    soleilY: interpolate(heure, [0, 0.1, 0.35, 0.65, 0.9, 1], [1.08, 0.78, 0.3, 0.34, 0.82, 1.08], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }),
    soleil: melange(heure, [0, 0.2, 0.4, 0.6, 0.8, 1] as const, [
      "#e4593f",
      "#e4593f",
      "#e8a24a",
      "#e8a24a",
      "#e4593f",
      "#e4593f",
    ]),
  };
}

/**
 * Le massif : 3 plans de pics + soleil + nuages + courbes de niveau.
 * `frame` anime la dérive des nuages et le scintillement des étoiles.
 */
export const Paysage: React.FC<{
  heure: number;
  frame: number;
  /** Éléments HTML posés dans le monde PAR-DESSUS le SVG (personnages…). */
  children?: React.ReactNode;
}> = ({ heure, frame, children }) => {
  const a = ambiance(heure);
  // Dérive très lente : quand la caméra travelle, un nuage rapide semble
  // « reculer » à l'écran — le mouvement caméra doit dominer.
  const deriveNuage = (frame * 0.15) % (MONDE_L + 800);
  const soleilY = a.soleilY * MONDE_H;
  return (
    <div style={{ position: "relative", width: MONDE_L, height: MONDE_H }}>
      <svg
        viewBox={`0 0 ${MONDE_L} ${MONDE_H}`}
        width={MONDE_L}
        height={MONDE_H}
        style={{ display: "block" }}
        aria-hidden>
      {/* Ciel en dégradé deux tons */}
      <defs>
        <linearGradient id="ciel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={a.cielHaut} />
          <stop offset="1" stopColor={a.ciel} />
        </linearGradient>
      </defs>
      <rect width={MONDE_L} height={MONDE_H} fill="url(#ciel)" />

      {/* Ciel nocturne : Voie lactée, champ d'étoiles, constellations
          fondues, étoile filante à la tombée de la nuit */}
      <CielEtoile
        largeur={MONDE_L}
        hauteur={MONDE_H * 0.72}
        opacite={a.etoiles}
        frame={frame}
        etoileFilanteA={930}
        voieLactee={interpolate(heure, [0.9, 0.99], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })}
      />

      {/* LE soleil (dessin partagé avec la forêt) qui monte/descend */}
      <Soleil cx={MONDE_L * 0.62} cy={soleilY} r={95} couleur={a.soleil} frame={frame} />

      {/* Courbes de niveau en filigrane dans le ciel */}
      <g fill="none" stroke={a.contour} strokeOpacity={0.28} strokeWidth={7}>
        <path d={`M -100 ${340 + DY} C 500 ${220 + DY}, 800 ${460 + DY}, 1400 ${340 + DY} S 2300 ${200 + DY}, 2700 ${320 + DY}`} />
        <path d={`M -100 ${520 + DY} C 550 ${400 + DY}, 850 ${640 + DY}, 1450 ${520 + DY} S 2350 ${380 + DY}, 2700 ${500 + DY}`} />
        <path d={`M -100 180 C 500 80, 900 260, 1500 160 S 2400 60, 2700 150`} />
      </g>

      {/* Plan lointain */}
      <polygon
        points={`0,${MONDE_H} 420,${620 + DY} 900,${MONDE_H}`}
        fill={a.picArriere}
      />
      <polygon
        points={`1500,${MONDE_H} 2050,${560 + DY} 2600,${MONDE_H}`}
        fill={a.picArriere}
      />

      {/* Grand pic central : deux faces (langage du logo). Face gauche
          CLAIRE : les silhouettes encre du duo s'y détachent. */}
      <polygon points={`600,${MONDE_H} 1300,${300 + DY} 1520,${MONDE_H}`} fill={a.picClair} />
      <polygon points={`1300,${300 + DY} 2100,${MONDE_H} 1520,${MONDE_H}`} fill={a.picFonce} />
      {/* Neige au sommet */}
      <path
        d={`M1300 ${300 + DY} L1436 ${556 + DY} L1368 ${520 + DY} L1300 ${598 + DY} L1232 ${526 + DY} L1164 ${556 + DY} Z`}
        fill={a.neige}
      />

      {/* Pic secondaire gauche */}
      <polygon points={`120,${MONDE_H} 640,${760 + DY} 1060,${MONDE_H}`} fill={a.picFonce} />
      <path
        d={`M640 ${760 + DY} L716 ${900 + DY} L678 ${880 + DY} L640 ${942 + DY} L602 ${884 + DY} L564 ${900 + DY} Z`}
        fill={a.neige}
      />

      {/* Nuages ronds qui dérivent */}
      <g fill={a.nuage} opacity={0.94}>
        <NuageRond x={((deriveNuage + 300) % (MONDE_L + 800)) - 400} y={640 + DY} echelle={1.15} />
        <NuageRond x={((deriveNuage * 0.7 + 1500) % (MONDE_L + 800)) - 400} y={430 + DY} echelle={0.85} />
        <NuageRond x={((deriveNuage * 0.45 + 2300) % (MONDE_L + 800)) - 400} y={860 + DY} echelle={1.4} />
        <NuageRond x={((deriveNuage * 0.55 + 700) % (MONDE_L + 800)) - 400} y={230} echelle={0.7} />
      </g>

        {/* Sol : bande au pied des pics */}
        <rect y={MONDE_H - 120} width={MONDE_L} height={120} fill={a.picFonce} />
      </svg>
      {/* Couches HTML posées dans le repère monde (personnages…) */}
      {children}
    </div>
  );
};

function NuageRond({ x, y, echelle }: { x: number; y: number; echelle: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${echelle})`}>
      <circle cx={0} cy={0} r={68} />
      <circle cx={100} cy={-44} r={88} />
      <circle cx={200} cy={10} r={60} />
      <rect x={-50} y={0} width={320} height={76} rx={38} />
    </g>
  );
}
