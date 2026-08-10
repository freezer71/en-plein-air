/**
 * Ciel nocturne de montagne — un vrai plan stellaire, pas un diagramme :
 * Voie lactée en bande diagonale diffuse, champ d'étoiles en trois strates
 * (poussière, moyennes, brillantes à éclat en croix), constellations réelles
 * fondues dans le champ (sans traits), étoile filante optionnelle.
 * Tout est déterministe (aucun Math.random) : rendu stable frame à frame.
 */

import { CASSIOPEE, Constellation, GRANDE_OURSE, ORION } from "./Constellations";

/** Suite pseudo-aléatoire déterministe sur [0,1). */
function bruit(i: number, sel: number): number {
  const v = Math.sin(i * 127.1 + sel * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

interface Etoile {
  x: number;
  y: number;
  r: number;
  phase: number;
}

/** Distance (0-1) d'un point à la bande lactée (diagonale douce). */
function distVoieLactee(x: number, y: number): number {
  // Bande centrée sur la droite y = 0.72 - 0.5x (coordonnées normalisées).
  const d = Math.abs(y - (0.72 - 0.5 * x)) / 0.75;
  return Math.min(1, d);
}

function genereEtoiles(nb: number, sel: number, versLaBande: boolean): Etoile[] {
  const etoiles: Etoile[] = [];
  let i = 0;
  let essais = 0;
  while (etoiles.length < nb && essais < nb * 6) {
    essais++;
    i++;
    const x = bruit(i, sel);
    const y = bruit(i, sel + 1);
    // Densité renforcée près de la Voie lactée pour la strate concernée.
    if (versLaBande && distVoieLactee(x, y) > 0.32 + bruit(i, sel + 2) * 0.25) {
      continue;
    }
    etoiles.push({
      x,
      y,
      r: 0.6 + bruit(i, sel + 3) * 1.1,
      phase: bruit(i, sel + 4) * Math.PI * 2,
    });
  }
  return etoiles;
}

const POUSSIERE = genereEtoiles(120, 1, false);
const BANDE = genereEtoiles(90, 7, true);
const MOYENNES = genereEtoiles(36, 13, false).map((e) => ({ ...e, r: e.r + 1.1 }));
const BRILLANTES = genereEtoiles(11, 23, false).map((e) => ({ ...e, r: e.r + 2.4 }));

export const CielEtoile: React.FC<{
  largeur: number;
  hauteur: number;
  opacite?: number;
  frame?: number;
  couleur?: string;
  /** Constellations réelles fondues dans le champ. */
  constellations?: boolean;
  /** Frame locale de départ de l'étoile filante (absente si undefined). */
  etoileFilanteA?: number;
  /** 0→1 : la Voie lactée n'émerge qu'en nuit profonde. */
  voieLactee?: number;
}> = ({
  largeur,
  hauteur,
  opacite = 1,
  frame = 0,
  couleur = "#e9e6da",
  constellations = true,
  etoileFilanteA,
  voieLactee = 1,
}) => {
  if (opacite <= 0.01) return null;

  // Étoile filante : file en diagonale sur ~16 frames.
  const pFilante =
    etoileFilanteA === undefined
      ? null
      : Math.min(1, Math.max(0, (frame - etoileFilanteA) / 16));

  return (
    <g opacity={opacite}>
      {/* Voie lactée : cinq voiles très doux le long de la diagonale —
          n'émerge qu'en nuit profonde (`voieLactee`). */}
      {voieLactee > 0.02
        ? [0.3, 0.24, 0.18, 0.12, 0.07].map((l, i) => (
            <path
              key={i}
              d={`M ${-0.1 * largeur} ${0.8 * hauteur}
                  C ${0.25 * largeur} ${0.62 * hauteur}, ${0.55 * largeur} ${0.42 * hauteur},
                    ${1.1 * largeur} ${0.2 * hauteur}`}
              fill="none"
              stroke={couleur}
              strokeOpacity={0.03 * voieLactee}
              strokeWidth={l * hauteur}
              strokeLinecap="round"
            />
          ))
        : null}

      {/* Poussière d'étoiles */}
      <g fill={couleur}>
        {POUSSIERE.map((e, i) => (
          <circle
            key={i}
            cx={e.x * largeur}
            cy={e.y * hauteur}
            r={e.r}
            opacity={0.3 + 0.25 * Math.abs(Math.sin(frame / 26 + e.phase))}
          />
        ))}
        {/* Surdensité dans la bande lactée */}
        {BANDE.map((e, i) => (
          <circle
            key={`b${i}`}
            cx={e.x * largeur}
            cy={e.y * hauteur}
            r={e.r * 0.85}
            opacity={0.35 + 0.25 * Math.abs(Math.sin(frame / 22 + e.phase))}
          />
        ))}
        {/* Étoiles moyennes */}
        {MOYENNES.map((e, i) => (
          <circle
            key={`m${i}`}
            cx={e.x * largeur}
            cy={e.y * hauteur}
            r={e.r}
            opacity={0.55 + 0.3 * Math.abs(Math.sin(frame / 19 + e.phase))}
          />
        ))}
      </g>

      {/* Brillantes : halo + éclat en croix */}
      {BRILLANTES.map((e, i) => {
        const x = e.x * largeur;
        const y = e.y * hauteur;
        const s = 0.7 + 0.3 * Math.abs(Math.sin(frame / 16 + e.phase));
        const b = e.r * 2.6 * s;
        return (
          <g key={`e${i}`}>
            <circle cx={x} cy={y} r={e.r * 2.4} fill={couleur} opacity={0.1 * s} />
            <circle cx={x} cy={y} r={e.r * 0.9} fill={couleur} opacity={0.95} />
            <g stroke={couleur} strokeOpacity={0.55 * s} strokeWidth={1.1}>
              <line x1={x - b} y1={y} x2={x + b} y2={y} />
              <line x1={x} y1={y - b} x2={x} y2={y + b} />
            </g>
          </g>
        );
      })}

      {/* Constellations réelles, fondues dans le champ (sans traits) */}
      {constellations ? (
        <>
          <Constellation
            def={GRANDE_OURSE}
            x={largeur * 0.08}
            y={hauteur * 0.1}
            largeur={largeur * 0.26}
            couleur={couleur}
            frame={frame}
            traits={false}
          />
          <Constellation
            def={CASSIOPEE}
            x={largeur * 0.7}
            y={hauteur * 0.07}
            largeur={largeur * 0.18}
            couleur={couleur}
            frame={frame}
            traits={false}
          />
          <Constellation
            def={ORION}
            x={largeur * 0.42}
            y={hauteur * 0.52}
            largeur={largeur * 0.2}
            couleur={couleur}
            frame={frame}
            traits={false}
          />
        </>
      ) : null}

      {/* Étoile filante : trace diagonale fugace */}
      {pFilante !== null && pFilante > 0 && pFilante < 1 ? (
        (() => {
          const x0 = largeur * 0.78;
          const y0 = hauteur * 0.08;
          const dx = -largeur * 0.34;
          const dy = hauteur * 0.3;
          const tx = x0 + dx * pFilante;
          const ty = y0 + dy * pFilante;
          const long = 0.16 * (1 - pFilante * 0.5);
          return (
            <g>
              <line
                x1={tx - dx * long}
                y1={ty - dy * long}
                x2={tx}
                y2={ty}
                stroke={couleur}
                strokeOpacity={0.75 * (1 - pFilante)}
                strokeWidth={2.2}
                strokeLinecap="round"
              />
              <circle cx={tx} cy={ty} r={2.6} fill={couleur} opacity={1 - pFilante * 0.7} />
            </g>
          );
        })()
      ) : null}
    </g>
  );
};
