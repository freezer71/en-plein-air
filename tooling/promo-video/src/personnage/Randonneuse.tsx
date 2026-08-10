import { useCurrentFrame } from "remotion";
import { CLAIR } from "../theme";

/**
 * Les randonneurs — un duo cohérent avec l'application : ELLE (bonnet à
 * pompon, queue de cheval, veste encre) et LUI (casquette, veste vert sapin
 * clair, silhouette un peu plus grande). Sacs blaze assortis.
 *
 * Silhouettes élancées en aplats, jamais de visage, jamais vues de près
 * (≤ ~35 % de la hauteur du cadre). Les membres ne sont pas des segments
 * rigides : articulations calculées par trigonométrie à chaque frame puis
 * membres tracés en polygones FUSELÉS (cuisse large → cheville fine) —
 * mouvement organique, rendu illustration.
 *
 * ViewBox 200×300, sol à y=290. `hauteur` = hauteur rendue en px.
 */

export type Qui = "femme" | "homme";

export type PoseRandonneuse =
  | "contemplation"
  | "sort-telephone"
  | "marche"
  | "assise";

export interface CouleursRandonneur {
  /** Corps, tête, membre éloigné. */
  corps: string;
  /** Membre proche (contraste de plans). */
  corpsClair: string;
  /** Membre éloigné quand il passe devant le torse (plus foncé que corps). */
  corpsFonce: string;
  /** Sac à dos et couvre-chef. */
  sac: string;
  /** Bâtons, semelles. */
  accessoire: string;
  /** Écran du téléphone (pose sort-telephone). */
  ecran: string;
}

const COULEURS_FEMME: CouleursRandonneur = {
  corps: CLAIR.ink,
  corpsClair: "#2e5b45",
  corpsFonce: "#142a1e",
  sac: CLAIR.blaze,
  accessoire: CLAIR.inkSoft,
  ecran: CLAIR.paperRaised,
};

// Nettement plus clair que les faces de montagne : il doit se détacher
// du décor vert (retour utilisateur : « même couleur que la montagne »).
const COULEURS_HOMME: CouleursRandonneur = {
  corps: "#4e8163",
  corpsClair: "#639678",
  corpsFonce: "#3b6a50",
  sac: CLAIR.blaze,
  accessoire: CLAIR.inkSoft,
  ecran: CLAIR.paperRaised,
};

/** Coque du téléphone, fixe comme sur le site. */
const COQUE = "#141b16";

const RAD = Math.PI / 180;

interface Point {
  x: number;
  y: number;
}

/** Normale unitaire au segment a→b. */
function normale(a: Point, b: Point): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = Math.hypot(dx, dy) || 1;
  return { x: -dy / l, y: dx / l };
}

/**
 * Membre fuselé : polygone lisse construit autour de l'os p0→p1→p2 avec une
 * largeur qui décroît (cuisse large, cheville fine). C'est ce qui distingue
 * une silhouette dessinée d'un bonhomme en bâtons.
 */
function membreEffile(
  p0: Point,
  p1: Point,
  p2: Point,
  w0: number,
  w1: number,
  w2: number,
): string {
  const n0 = normale(p0, p1);
  const n2 = normale(p1, p2);
  let nx = n0.x + n2.x;
  let ny = n0.y + n2.y;
  const l1 = Math.hypot(nx, ny) || 1;
  nx /= l1;
  ny /= l1;
  const n1 = { x: nx, y: ny };
  const off = (p: Point, n: Point, w: number, signe: 1 | -1): Point => ({
    x: p.x + (signe * n.x * w) / 2,
    y: p.y + (signe * n.y * w) / 2,
  });
  const a = off(p0, n0, w0, 1);
  const b = off(p1, n1, w1, 1);
  const cpt = off(p2, n2, w2, 1);
  const f = off(p2, n2, w2, -1);
  const g = off(p1, n1, w1, -1);
  const h = off(p0, n0, w0, -1);
  return (
    `M ${a.x} ${a.y} Q ${b.x} ${b.y} ${cpt.x} ${cpt.y} ` +
    `A ${w2 / 2} ${w2 / 2} 0 0 1 ${f.x} ${f.y} ` +
    `Q ${g.x} ${g.y} ${h.x} ${h.y} ` +
    `A ${w0 / 2} ${w0 / 2} 0 0 1 ${a.x} ${a.y} Z`
  );
}

export const Randonneur: React.FC<{
  qui: Qui;
  pose: PoseRandonneuse;
  /** Avancement dans la pose (sort-telephone : 0 bras baissé → 1 levé). */
  progression?: number;
  hauteur?: number;
  couleurs?: CouleursRandonneur;
  /** Miroir horizontal (marcher vers la gauche). */
  miroir?: boolean;
  /** Décalage de frames (désynchroniser les cycles de marche du duo). */
  dephasage?: number;
}> = ({
  qui,
  pose,
  progression = 0,
  hauteur = 300,
  couleurs,
  miroir = false,
  dephasage = 0,
}) => {
  const frame = useCurrentFrame() + dephasage;
  const c = couleurs ?? (qui === "femme" ? COULEURS_FEMME : COULEURS_HOMME);
  return (
    <svg
      viewBox="0 0 200 300"
      width={(hauteur * 200) / 300}
      height={hauteur}
      style={{
        display: "block",
        transform: miroir ? "scaleX(-1)" : undefined,
      }}
      aria-hidden>
      {/* Lui est un peu plus grand : échelle ancrée au sol. */}
      <g
        transform={
          qui === "homme" ? "translate(100 290) scale(1.07) translate(-100 -290)" : undefined
        }>
        {pose === "contemplation" ? (
          <PoseDos frame={frame} c={c} qui={qui} />
        ) : pose === "assise" ? (
          <PoseAssise frame={frame} c={c} qui={qui} />
        ) : (
          <PoseProfil
            frame={frame}
            c={c}
            qui={qui}
            marche={pose === "marche"}
            telephone={pose === "sort-telephone" ? progression : null}
          />
        )}
      </g>
    </svg>
  );
};

/** Compat : l'ancienne randonneuse seule. */
export const Randonneuse: React.FC<{
  pose: PoseRandonneuse;
  progression?: number;
  hauteur?: number;
  miroir?: boolean;
}> = (props) => <Randonneur qui="femme" {...props} />;

/**
 * Couvre-chef sur tête ronde : bonnet à revers + pompon (elle),
 * casquette à visière (lui). `sens` oriente la visière (profil).
 */
function Tete({
  cx,
  cy,
  r,
  c,
  qui,
  sens = 1,
}: {
  cx: number;
  cy: number;
  r: number;
  c: CouleursRandonneur;
  qui: Qui;
  sens?: 1 | -1;
}) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={c.corps} />
      {qui === "femme" ? (
        <>
          <path
            d={`M ${cx - r} ${cy - r * 0.38} A ${r} ${r} 0 0 1 ${cx + r} ${
              cy - r * 0.38
            } Z`}
            fill={c.sac}
          />
          <rect
            x={cx - r - 1}
            y={cy - r * 0.5}
            width={2 * r + 2}
            height={r * 0.3}
            rx={r * 0.15}
            fill={c.sac}
          />
          <circle cx={cx} cy={cy - r - 4} r={5} fill={c.sac} />
        </>
      ) : (
        <>
          <path
            d={`M ${cx - r} ${cy - r * 0.3} A ${r} ${r} 0 0 1 ${cx + r} ${
              cy - r * 0.3
            } Z`}
            fill={c.sac}
          />
          {/* Visière vers l'avant (sens) — invisible de dos (sens=0 interdit). */}
          <path
            d={`M ${cx + sens * (r - 3)} ${cy - r * 0.34}
                l ${sens * 15} 1.5
                a 3 3 0 0 1 2.5 3.8 l -0.6 1.6
                l ${-sens * 17} -2.4 Z`}
            fill={c.sac}
          />
        </>
      )}
    </g>
  );
}

/** Casquette vue de dos : calotte + bouton, pas de visière visible. */
function CoiffeDos({
  cx,
  cy,
  r,
  c,
  qui,
}: {
  cx: number;
  cy: number;
  r: number;
  c: CouleursRandonneur;
  qui: Qui;
}) {
  if (qui === "femme") {
    return (
      <>
        <path
          d={`M ${cx - r} ${cy - r * 0.38} A ${r} ${r} 0 0 1 ${cx + r} ${
            cy - r * 0.38
          } Z`}
          fill={c.sac}
        />
        <rect
          x={cx - r - 1}
          y={cy - r * 0.5}
          width={2 * r + 2}
          height={r * 0.3}
          rx={r * 0.15}
          fill={c.sac}
        />
        <circle cx={cx} cy={cy - r - 4} r={5} fill={c.sac} />
      </>
    );
  }
  return (
    <>
      <path
        d={`M ${cx - r} ${cy - r * 0.3} A ${r} ${r} 0 0 1 ${cx + r} ${cy - r * 0.3} Z`}
        fill={c.sac}
      />
      <circle cx={cx} cy={cy - r * 0.65 - r * 0.35} r={2.5} fill={c.corpsFonce} opacity={0.5} />
      {/* Bande arrière de la casquette */}
      <path
        d={`M ${cx - r + 2} ${cy - r * 0.3} L ${cx + r - 2} ${cy - r * 0.3}`}
        stroke={c.corpsFonce}
        strokeOpacity={0.3}
        strokeWidth={2}
      />
    </>
  );
}

/** Queue de cheval souple : mèche effilée qui ondule (elle seulement). */
function QueueDeCheval({
  x0,
  y0,
  vent,
  sens,
  c,
}: {
  x0: number;
  y0: number;
  vent: number;
  sens: 1 | -1;
  c: CouleursRandonneur;
}) {
  const s = sens;
  return (
    <path
      d={`M ${x0} ${y0}
          C ${x0 + s * 10} ${y0 + 8}, ${x0 + s * (13 + vent)} ${y0 + 20},
            ${x0 + s * (10 + vent * 1.8)} ${y0 + 34}
          C ${x0 + s * (8 + vent * 2.2)} ${y0 + 41}, ${x0 + s * (3 + vent)} ${
            y0 + 44
          }, ${x0 + s * (1 + vent * 0.8)} ${y0 + 40}
          C ${x0 + s * (4 + vent * 0.5)} ${y0 + 30}, ${x0 + s * 4} ${y0 + 16},
            ${x0 - s * 1.5} ${y0 + 3} Z`}
      fill={c.corps}
    />
  );
}

/** Petit pied effilé, semelle horizontale. Origine à la cheville. */
function Pied({ couleur }: { couleur: string }) {
  return (
    <path
      d={`M -6 -6 h 10 c 5 0.5 9 3 11 6 l 0.5 2 a 3.5 3.5 0 0 1 -3.5 4 h -18 Z`}
      fill={couleur}
    />
  );
}

/** Jambe de profil fuselée, articulations calculées. */
function JambeProfil({
  hanche,
  alpha,
  flexion,
  couleur,
}: {
  hanche: Point;
  alpha: number;
  flexion: number;
  couleur: string;
}) {
  const L1 = 53;
  const L2 = 51;
  const a = alpha * RAD;
  const b = (alpha - flexion) * RAD;
  const genou = { x: hanche.x + L1 * Math.sin(a), y: hanche.y + L1 * Math.cos(a) };
  const cheville = { x: genou.x + L2 * Math.sin(b), y: genou.y + L2 * Math.cos(b) };
  return (
    <g>
      <path d={membreEffile(hanche, genou, cheville, 18, 11, 7)} fill={couleur} />
      <g transform={`translate(${cheville.x} ${cheville.y + 3})`}>
        <Pied couleur={couleur} />
      </g>
    </g>
  );
}

/** Bras de profil fuselé, coude naturel. */
function BrasProfil({
  epaule,
  swing,
  couleur,
  baton,
  accessoire,
}: {
  epaule: Point;
  swing: number;
  couleur: string;
  baton?: boolean;
  accessoire?: string;
}) {
  const L1 = 40;
  const L2 = 36;
  const a = swing * RAD;
  const b = (swing + 18) * RAD;
  const coude = { x: epaule.x + L1 * Math.sin(a), y: epaule.y + L1 * Math.cos(a) };
  const main = { x: coude.x + L2 * Math.sin(b), y: coude.y + L2 * Math.cos(b) };
  return (
    <g>
      {baton && accessoire ? (
        <path
          d={`M ${main.x + 2} ${main.y} L ${main.x + 10 - swing * 0.5} 286`}
          stroke={accessoire}
          strokeWidth={3}
          strokeLinecap="round"
        />
      ) : null}
      <path d={membreEffile(epaule, coude, main, 13, 8.5, 6)} fill={couleur} />
    </g>
  );
}

/** P1 — de dos, planté(e) face au massif, bâtons aux mains. */
function PoseDos({
  frame,
  c,
  qui,
}: {
  frame: number;
  c: CouleursRandonneur;
  qui: Qui;
}) {
  const sway = Math.sin(frame / 24) * 1.1;
  const vent = Math.sin(frame / 9) * 3;
  return (
    <g transform={`rotate(${sway} 100 290)`}>
      {/* Bâtons */}
      <g stroke={c.accessoire} strokeWidth={3} strokeLinecap="round">
        <path d="M 70 160 L 63 286" />
        <path d="M 130 160 L 137 286" />
      </g>
      {/* Bloc bassin : soude les jambes au buste, aucun jour sous l'ourlet */}
      <rect x={85} y={164} width={30} height={30} rx={9} fill={c.corps} />
      {/* Jambes fuselées, ancrées haut dans le bassin */}
      <path
        d={membreEffile({ x: 92, y: 176 }, { x: 91, y: 228 }, { x: 90, y: 276 }, 17, 10.5, 7)}
        fill={c.corps}
      />
      <path
        d={membreEffile({ x: 108, y: 176 }, { x: 109, y: 228 }, { x: 110, y: 276 }, 17, 10.5, 7)}
        fill={c.corps}
      />
      {/* Pieds de dos : petits blocs discrets */}
      <rect x={83} y={276} width={14} height={11} rx={5} fill={c.corps} />
      <rect x={103} y={276} width={14} height={11} rx={5} fill={c.corps} />
      {/* Bras fuselés : l'attache est RENTRÉE sous l'épaule de la veste */}
      <path
        d={membreEffile({ x: 83, y: 104 }, { x: 75, y: 132 }, { x: 70, y: 160 }, 13, 8, 5.5)}
        fill={c.corpsClair}
      />
      <path
        d={membreEffile({ x: 117, y: 104 }, { x: 125, y: 132 }, { x: 130, y: 160 }, 13, 8, 5.5)}
        fill={c.corpsClair}
      />
      <circle cx={70} cy={161} r={4.5} fill={c.corpsClair} />
      <circle cx={130} cy={161} r={4.5} fill={c.corpsClair} />
      {/* Veste : épaules larges et carrées, taille douce, ourlet près du corps */}
      <path
        d="M 78 98 C 76 122, 78 148, 82 170 C 83 180, 82 186, 80 190 L 120 190 C 118 186, 117 180, 118 170 C 122 148, 124 122, 122 98 C 117 90, 109 87, 100 87 C 91 87, 83 90, 78 98 Z"
        fill={c.corps}
      />
      {qui === "femme" ? (
        <QueueDeCheval x0={100} y0={68} vent={vent} sens={1} c={c} />
      ) : null}
      {/* Sac de rando fin, porté haut */}
      <rect x={82} y={100} width={36} height={66} rx={13} fill={c.sac} />
      <path d="M 82 122 L 118 122" stroke={c.corps} strokeOpacity={0.24} strokeWidth={3.5} />
      <rect x={94} y={146} width={12} height={9} rx={3.5} fill={c.corps} opacity={0.2} />
      {/* Cou */}
      <path d="M 100 72 L 100 94" stroke={c.corps} strokeWidth={10} strokeLinecap="round" />
      <circle cx={100} cy={56} r={19} fill={c.corps} />
      <CoiffeDos cx={100} cy={56} r={19} c={c} qui={qui} />
    </g>
  );
}

/** Profil droit — marche (cinématique calculée) et sortie du téléphone. */
function PoseProfil({
  frame,
  c,
  qui,
  marche,
  telephone,
}: {
  frame: number;
  c: CouleursRandonneur;
  qui: Qui;
  marche: boolean;
  /** null = pas de téléphone ; sinon 0 → 1. */
  telephone: number | null;
}) {
  // Foulée : ~26 frames, amplitude douce.
  const t = (frame / 26) * Math.PI * 2;
  const cuisseProche = marche ? Math.sin(t) * 20 : 4;
  const cuisseLoin = marche ? Math.sin(t + Math.PI) * 20 : -5;
  const genouProche = marche ? 42 * Math.pow(Math.max(0, Math.cos(t)), 1.3) : 6;
  const genouLoin = marche ? 42 * Math.pow(Math.max(0, -Math.cos(t)), 1.3) : 12;
  const bras = marche ? Math.sin(t + Math.PI) * 14 : 2;
  const bob = marche ? Math.abs(Math.sin(t)) * -2.5 : 0;
  const lean = marche ? 4 : 2;
  const vent = Math.sin(frame / 8) * 2.5;

  const hanche = { x: 100, y: 178 };
  const epaule = { x: 102, y: 100 };
  const p = telephone ?? 0;

  return (
    <g transform={`translate(0 ${bob}) rotate(${lean} ${hanche.x} ${hanche.y})`}>
      {/* Bloc bassin derrière les jambes : soude les membres au buste */}
      <rect x={89} y={162} width={28} height={30} rx={9} fill={c.corps} />
      {/* Jambe et bras éloignés */}
      <JambeProfil
        hanche={hanche}
        alpha={cuisseLoin}
        flexion={genouLoin}
        couleur={c.corps}
      />
      <BrasProfil
        epaule={epaule}
        swing={-bras}
        couleur={c.corpsFonce}
        baton={marche}
        accessoire={c.accessoire}
      />
      {qui === "femme" ? (
        <QueueDeCheval x0={95} y0={68} vent={vent} sens={-1} c={c} />
      ) : null}
      {/* Sac fin porté haut */}
      <rect x={64} y={98} width={30} height={68} rx={13} fill={c.sac} />
      <path d="M 64 120 L 94 120" stroke={c.corps} strokeOpacity={0.24} strokeWidth={3.5} />
      <rect x={68} y={138} width={11} height={20} rx={4.5} fill={c.corps} opacity={0.18} />
      {/* Veste de profil : épaule pleine, penché avant, ourlet près du corps */}
      <path
        d="M 108 76 C 100 78, 95 86, 93 102 C 91 126, 92 150, 92 168 C 92 180, 91 188, 89 193 L 116 193 C 115 186, 115 178, 116 166 C 118 138, 118 110, 116 94 C 114 82, 112 78, 108 76 Z"
        fill={c.corps}
      />
      {/* Sangle du sac */}
      <path
        d="M 104 88 C 100 116, 99 146, 100 176"
        stroke={c.sac}
        strokeWidth={6}
        fill="none"
        strokeLinecap="round"
      />
      {/* Jambe proche */}
      <JambeProfil
        hanche={hanche}
        alpha={cuisseProche}
        flexion={genouProche}
        couleur={c.corpsClair}
      />
      {/* Cou + tête */}
      <path d="M 106 74 L 104 92" stroke={c.corps} strokeWidth={10} strokeLinecap="round" />
      <Tete cx={110} cy={58} r={18} c={c} qui={qui} sens={1} />
      {/* Bras proche : balance, ou monte le téléphone */}
      {telephone === null ? (
        <BrasProfil
          epaule={epaule}
          swing={bras}
          couleur={c.corpsClair}
          baton={marche}
          accessoire={c.accessoire}
        />
      ) : (
        <BrasTelephone epaule={epaule} p={p} c={c} />
      )}
    </g>
  );
}

/** Bras qui sort le téléphone : main de la poche au regard, courbe lisse. */
function BrasTelephone({
  epaule,
  p,
  c,
}: {
  epaule: Point;
  p: number;
  c: CouleursRandonneur;
}) {
  const main = {
    x: epaule.x + 12 + p * 22,
    y: epaule.y + 68 - p * 62,
  };
  const coude = {
    x: epaule.x + 6 + p * 8,
    y: epaule.y + 38 - p * 6,
  };
  const angleTel = -8 - p * 6;
  return (
    <g>
      <path d={membreEffile(epaule, coude, main, 13, 8.5, 6)} fill={c.corpsClair} />
      <g transform={`translate(${main.x + 3} ${main.y - 2}) rotate(${angleTel})`}>
        <rect x={-8} y={-15} width={16} height={28} rx={4.5} fill={COQUE} />
        <rect x={-5.8} y={-12.5} width={11.6} height={23} rx={2.5} fill={c.ecran} />
      </g>
    </g>
  );
}

/** P4 — assis(e) par terre au bivouac, genoux remontés, dos rond détendu. */
function PoseAssise({
  frame,
  c,
  qui,
}: {
  frame: number;
  c: CouleursRandonneur;
  qui: Qui;
}) {
  const respiration = Math.sin(frame / 26);
  const vent = Math.sin(frame / 10) * 2;
  return (
    <g>
      {/* Jambe éloignée : cuisse vers le genou haut, tibia vers le sol */}
      <path
        d={membreEffile({ x: 94, y: 276 }, { x: 122, y: 240 }, { x: 130, y: 280 }, 16, 11, 7)}
        fill={c.corps}
      />
      <g transform="translate(130 283)">
        <Pied couleur={c.corps} />
      </g>
      {/* Buste : dos rond, respiration */}
      <g transform={`rotate(${respiration * 1.4} 90 282)`}>
        <path
          d="M 102 190 C 86 198, 78 222, 78 250 C 78 268, 82 280, 88 288 L 108 288 C 111 266, 112 236, 110 212 C 108 198, 106 192, 102 190 Z"
          fill={c.corps}
        />
        {qui === "femme" ? (
          <QueueDeCheval x0={90} y0={178} vent={vent} sens={-1} c={c} />
        ) : null}
        {/* Cou + tête penchée vers le feu */}
        <path d="M 104 176 L 102 196" stroke={c.corps} strokeWidth={8} strokeLinecap="round" />
        <Tete cx={107} cy={166} r={17} c={c} qui={qui} sens={1} />
        {/* Bras détendu vers le genou */}
        <path
          d={membreEffile({ x: 103, y: 204 }, { x: 110, y: 228 }, { x: 124, y: 244 }, 11, 8, 5.5)}
          fill={c.corpsClair}
        />
        <circle cx={125} cy={245} r={4.5} fill={c.corpsClair} />
      </g>
      {/* Jambe proche */}
      <path
        d={membreEffile({ x: 96, y: 278 }, { x: 126, y: 246 }, { x: 134, y: 282 }, 16, 11, 7)}
        fill={c.corpsClair}
      />
      <g transform="translate(134 285)">
        <Pied couleur={c.corpsClair} />
      </g>
    </g>
  );
}
