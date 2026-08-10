/**
 * Vraies constellations — géométries fidèles au ciel (positions relatives
 * des étoiles principales, magnitudes traduites en tailles) :
 * la Grande Ourse (le « chariot »), Cassiopée (le W) et Orion (baudrier,
 * Bételgeuse, Rigel). Tracés d'astérisme en filigrane pour qu'on les
 * reconnaisse, scintillement léger et déterministe.
 */

export interface EtoileConstellation {
  nom: string;
  x: number;
  y: number;
  /** Magnitude apparente (plus petit = plus brillant). */
  mag: number;
}

export interface ConstellationDef {
  nom: string;
  etoiles: EtoileConstellation[];
  /** Segments de l'astérisme (indices dans `etoiles`). */
  traits: [number, number][];
}

/** Le chariot de la Grande Ourse — positions relatives réelles. */
export const GRANDE_OURSE: ConstellationDef = {
  nom: "Grande Ourse",
  etoiles: [
    { nom: "Dubhe", x: 0.93, y: 0.0, mag: 1.79 },
    { nom: "Merak", x: 0.98, y: 0.26, mag: 2.37 },
    { nom: "Phecda", x: 0.72, y: 0.33, mag: 2.44 },
    { nom: "Megrez", x: 0.66, y: 0.09, mag: 3.31 },
    { nom: "Alioth", x: 0.47, y: 0.09, mag: 1.77 },
    { nom: "Mizar", x: 0.28, y: 0.14, mag: 2.27 },
    { nom: "Alkaid", x: 0.0, y: 0.28, mag: 1.86 },
  ],
  traits: [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
    [3, 4],
    [4, 5],
    [5, 6],
  ],
};

/** Le W de Cassiopée. */
export const CASSIOPEE: ConstellationDef = {
  nom: "Cassiopée",
  etoiles: [
    { nom: "Caph", x: 0.0, y: 0.18 , mag: 2.28 },
    { nom: "Schedar", x: 0.24, y: 0.4, mag: 2.24 },
    { nom: "Gamma Cas", x: 0.46, y: 0.12, mag: 2.47 },
    { nom: "Ruchbah", x: 0.7, y: 0.32, mag: 2.68 },
    { nom: "Segin", x: 1.0, y: 0.0, mag: 3.35 },
  ],
  traits: [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4],
  ],
};

/** Orion : épaules, baudrier (les Trois Rois), pieds. */
export const ORION: ConstellationDef = {
  nom: "Orion",
  etoiles: [
    { nom: "Bételgeuse", x: 0.24, y: 0.0, mag: 0.5 },
    { nom: "Bellatrix", x: 0.76, y: 0.06, mag: 1.64 },
    { nom: "Alnitak", x: 0.4, y: 0.45, mag: 1.77 },
    { nom: "Alnilam", x: 0.49, y: 0.49, mag: 1.69 },
    { nom: "Mintaka", x: 0.58, y: 0.53, mag: 2.23 },
    { nom: "Saiph", x: 0.3, y: 0.97, mag: 2.09 },
    { nom: "Rigel", x: 0.83, y: 1.0, mag: 0.13 },
  ],
  traits: [
    [0, 2],
    [1, 4],
    [2, 3],
    [3, 4],
    [2, 5],
    [4, 6],
  ],
};

/** Rayon d'affichage dérivé de la magnitude réelle. */
function rayon(mag: number, echelle: number): number {
  return (4.6 - mag * 0.9) * echelle * 0.011;
}

export const Constellation: React.FC<{
  def: ConstellationDef;
  x: number;
  y: number;
  /** Largeur rendue (les positions relatives y sont multipliées). */
  largeur: number;
  couleur?: string;
  opacite?: number;
  frame?: number;
  /** Afficher les traits d'astérisme. */
  traits?: boolean;
}> = ({ def, x, y, largeur, couleur = "#e9e6da", opacite = 1, frame = 0, traits = true }) => {
  if (opacite <= 0.01) return null;
  return (
    <g transform={`translate(${x} ${y})`} opacity={opacite}>
      {traits ? (
        <g stroke={couleur} strokeOpacity={0.22} strokeWidth={largeur * 0.006}>
          {def.traits.map(([a, b]) => {
            const ea = def.etoiles[a]!;
            const eb = def.etoiles[b]!;
            return (
              <line
                key={`${a}-${b}`}
                x1={ea.x * largeur}
                y1={ea.y * largeur * 0.62}
                x2={eb.x * largeur}
                y2={eb.y * largeur * 0.62}
              />
            );
          })}
        </g>
      ) : null}
      {def.etoiles.map((e, i) => (
        <circle
          key={e.nom}
          cx={e.x * largeur}
          cy={e.y * largeur * 0.62}
          r={rayon(e.mag, largeur)}
          fill={couleur}
          opacity={0.7 + 0.3 * Math.abs(Math.sin(frame / 16 + i * 2.1))}
        />
      ))}
    </g>
  );
};
