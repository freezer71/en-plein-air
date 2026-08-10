/**
 * Bande de forêt qui défile — décor varié en plans de parallaxe : chaîne de
 * collines au fond, mélange sapins/feuillus, rochers, balise GR peinte,
 * sentier ondulant. Conçue pour la moitié haute du chapitre hors-ligne :
 * le décor défile, le duo marche sur place au premier plan.
 */

import { CLAIR } from "../theme";
import { Soleil as SoleilPartage } from "./Soleil";

const L = 1400;
const H = 800;

function Sapin({
  x,
  sol,
  h,
  couleur,
}: {
  x: number;
  sol: number;
  h: number;
  couleur: string;
}) {
  const w = h * 0.44;
  return (
    <g transform={`translate(${x} ${sol})`}>
      <rect x={-h * 0.035} y={-h * 0.1} width={h * 0.07} height={h * 0.1} fill={couleur} />
      <polygon points={`0,${-h} ${-w / 2},${-h * 0.28} ${w / 2},${-h * 0.28}`} fill={couleur} />
      <polygon
        points={`0,${-h * 0.82} ${-w * 0.62},${-h * 0.12} ${w * 0.62},${-h * 0.12}`}
        fill={couleur}
      />
    </g>
  );
}

/** Feuillu : houppier rond sur tronc court. */
function Feuillu({
  x,
  sol,
  h,
  couleur,
}: {
  x: number;
  sol: number;
  h: number;
  couleur: string;
}) {
  return (
    <g transform={`translate(${x} ${sol})`}>
      <rect x={-h * 0.05} y={-h * 0.34} width={h * 0.1} height={h * 0.34} fill={couleur} />
      <circle cx={0} cy={-h * 0.62} r={h * 0.34} fill={couleur} />
      <circle cx={-h * 0.24} cy={-h * 0.46} r={h * 0.22} fill={couleur} />
      <circle cx={h * 0.24} cy={-h * 0.48} r={h * 0.24} fill={couleur} />
    </g>
  );
}

/** Rocher : polygone irrégulier posé au sol. */
function Rocher({
  x,
  sol,
  taille,
  couleur,
  balise,
}: {
  x: number;
  sol: number;
  taille: number;
  couleur: string;
  balise?: boolean;
}) {
  const t = taille;
  return (
    <g transform={`translate(${x} ${sol})`}>
      <path
        d={`M ${-t} 0 L ${-t * 0.7} ${-t * 0.62} L ${-t * 0.1} ${-t * 0.85} L ${t * 0.6} ${-t * 0.55} L ${t} 0 Z`}
        fill={couleur}
      />
      {balise ? (
        <g transform={`translate(${-t * 0.28} ${-t * 0.62})`}>
          <rect width={t * 0.42} height={t * 0.14} rx={2} fill="#fffdf6" />
          <rect y={t * 0.14} width={t * 0.42} height={t * 0.14} rx={2} fill={CLAIR.blaze} />
        </g>
      ) : null}
    </g>
  );
}

interface Item {
  type: "sapin" | "feuillu" | "rocher";
  x: number;
  h: number;
}

/** Rangée déterministe mêlant sapins, feuillus et rochers. */
function rang(graine: number, nb: number, varie: boolean): Item[] {
  return Array.from({ length: nb }, (_, i) => {
    const a = Math.sin((i + 1) * 91.7 * graine) * 43758.5453;
    const frac = a - Math.floor(a);
    const type: Item["type"] = !varie
      ? "sapin"
      : frac > 0.72
        ? "feuillu"
        : frac > 0.6
          ? "rocher"
          : "sapin";
    return {
      type,
      x: (i + frac * 0.8) * (L / nb),
      h: type === "rocher" ? 34 + frac * 30 : 120 + frac * 110,
    };
  });
}

const PLAN_LOIN = rang(1.3, 12, false);
const PLAN_MILIEU = rang(2.7, 9, true);
const PLAN_PROCHE = rang(4.1, 6, true);

/** Nuages du ciel de la forêt : le deuxième croise la course du soleil. */
const NUAGES = [
  { y: H * 0.16, echelle: 0.75, vitesse: 0.5, depart: 150 },
  { y: H * 0.1, echelle: 1.05, vitesse: 0.8, depart: 820 },
  { y: H * 0.24, echelle: 0.6, vitesse: 0.35, depart: 1500 },
];

/**
 * Course du soleil en forêt : arc paramétrique dont le centre est sous
 * l'horizon. Le DESSIN lui-même est le composant partagé de toute la vidéo
 * (nature/Soleil.tsx) — même halo, mêmes rayons que le plan montagne.
 */
function Soleil({
  progression,
  vueL,
  derive,
}: {
  progression: number;
  vueL: number;
  derive: number;
}) {
  // Arc : de 152° (lever, gauche) à 28° (soir, droite).
  const theta = ((152 - progression * 124) * Math.PI) / 180;
  const cx = vueL * 0.5 + Math.cos(theta) * vueL * 0.44;
  const cy = H * 0.78 - Math.sin(theta) * H * 0.62;
  return <SoleilPartage cx={cx} cy={cy} r={54} couleur="#e8a24a" frame={derive / 7} />;
}

/** Chaînes de collines du fond (2 plans), en lignes brisées douces. */
const COLLINES_1 =
  `M 0 ${H * 0.62} L 180 ${H * 0.5} L 360 ${H * 0.6} L 560 ${H * 0.44} ` +
  `L 760 ${H * 0.58} L 980 ${H * 0.47} L 1200 ${H * 0.6} L 1400 ${H * 0.52} ` +
  `L 1400 ${H} L 0 ${H} Z`;
const COLLINES_2 =
  `M 0 ${H * 0.72} L 240 ${H * 0.6} L 470 ${H * 0.7} L 700 ${H * 0.56} ` +
  `L 940 ${H * 0.7} L 1180 ${H * 0.6} L 1400 ${H * 0.7} L 1400 ${H} L 0 ${H} Z`;

/**
 * `defilement` en px (croissant = on avance vers la droite du monde).
 * La bande boucle sans couture (motifs répétés modulo L).
 */
export const Foret: React.FC<{
  defilement: number;
  largeur: number;
  hauteur: number;
  /** 0→1 : le soleil décrit son arc au-dessus des collines (temps qui passe). */
  soleil?: number;
}> = ({ defilement, largeur, hauteur, soleil }) => {
  const echelle = hauteur / H;
  const plans: {
    items: Item[];
    vitesse: number;
    couleur: string;
    tailleFactor: number;
    sol: number;
  }[] = [
    { items: PLAN_LOIN, vitesse: 0.35, couleur: "#3f6150", tailleFactor: 0.55, sol: H * 0.8 },
    { items: PLAN_MILIEU, vitesse: 0.6, couleur: "#2e5b45", tailleFactor: 0.85, sol: H * 0.88 },
    { items: PLAN_PROCHE, vitesse: 1, couleur: "#1e3a2b", tailleFactor: 1.25, sol: H * 1.0 },
  ];
  const copies = Math.ceil(largeur / (L * echelle)) + 2;
  const vueL = largeur / echelle;
  return (
    <div
      style={{
        position: "relative",
        width: largeur,
        height: hauteur,
        overflow: "hidden",
        backgroundColor: CLAIR.paper,
      }}>
      <svg
        viewBox={`0 0 ${vueL} ${H}`}
        width={largeur}
        height={hauteur}
        style={{ display: "block" }}
        aria-hidden>
        {/* Courbes de niveau en filigrane */}
        <g fill="none" stroke={CLAIR.inkFaint} strokeOpacity={0.22} strokeWidth={3}>
          <path d={`M -100 140 C 300 80, 600 200, 1000 140 S 1700 60, 2200 130`} />
          <path d={`M -100 250 C 350 190, 650 310, 1050 250 S 1750 170, 2200 240`} />
        </g>
        {/* Le soleil : vraie course en ARC DE CERCLE (lever orangé bas à
            gauche → zénith doré → descente), rayons doux, voilé quand un
            nuage le croise. */}
        {soleil !== undefined ? (
          <Soleil progression={soleil} vueL={vueL} derive={defilement} />
        ) : null}
        {/* Nuages qui dérivent (celui du milieu croise le soleil) */}
        {soleil !== undefined ? (
          <g fill="#fffdf6" opacity={0.92}>
            {NUAGES.map(({ y, echelle, vitesse, depart }, i) => {
              const x = ((defilement * vitesse + depart) % (vueL + 900)) - 450;
              return (
                <g key={i} transform={`translate(${x} ${y}) scale(${echelle})`}>
                  <circle cx={0} cy={0} r={52} />
                  <circle cx={78} cy={-32} r={66} />
                  <circle cx={152} cy={8} r={46} />
                  <rect x={-40} y={0} width={240} height={56} rx={28} />
                </g>
              );
            })}
          </g>
        ) : null}
        {/* Chaînes de collines lointaines (parallaxe lente) */}
        {[
          { d: COLLINES_1, vitesse: 0.12, fill: "#8fa89b", opacity: 0.5 },
          { d: COLLINES_2, vitesse: 0.2, fill: "#5f8471", opacity: 0.55 },
        ].map(({ d, vitesse, fill, opacity }) => {
          const decal = (defilement * vitesse) % L;
          return (
            <g key={fill} fill={fill} opacity={opacity}>
              {Array.from({ length: copies }, (_, ci) => (
                <path key={ci} d={d} transform={`translate(${ci * L - decal} 0)`} />
              ))}
            </g>
          );
        })}
        {/* Sentier ondulant au sol, dans l'axe de marche */}
        <path
          d={`M -50 ${H * 0.93} C 300 ${H * 0.89}, 500 ${H * 0.97}, 900 ${H * 0.93} S 1600 ${H * 0.87}, ${vueL + 100} ${H * 0.93}`}
          fill="none"
          stroke="#cdc4ab"
          strokeWidth={30}
          strokeLinecap="round"
        />
        {plans.map((plan, pi) => {
          const decal = (defilement * plan.vitesse) % L;
          return (
            <g key={pi}>
              {Array.from({ length: copies }, (_, ci) => (
                <g key={ci} transform={`translate(${ci * L - decal} 0)`}>
                  {plan.items.map((s, si) =>
                    s.type === "sapin" ? (
                      <Sapin
                        key={si}
                        x={s.x}
                        sol={plan.sol}
                        h={s.h * plan.tailleFactor}
                        couleur={plan.couleur}
                      />
                    ) : s.type === "feuillu" ? (
                      <Feuillu
                        key={si}
                        x={s.x}
                        sol={plan.sol}
                        h={s.h * plan.tailleFactor * 0.85}
                        couleur={plan.couleur}
                      />
                    ) : (
                      <Rocher
                        key={si}
                        x={s.x}
                        sol={plan.sol}
                        taille={s.h * plan.tailleFactor}
                        couleur="#7d8a80"
                        balise={pi === 2 && si % 2 === 0}
                      />
                    ),
                  )}
                </g>
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
};
