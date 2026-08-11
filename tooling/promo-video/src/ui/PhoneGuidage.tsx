import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { getLength, getPointAtLength, getTangentAtLength } from "@remotion/paths";
import { ARCHIVO } from "../fontes";
import { CLAIR } from "../theme";
import { Icone, type NomIcone } from "./icones";

/**
 * L'écran de guidage — port Remotion du landing-phone-mockup du site :
 * même tracé en S, mêmes courbes de niveau, même chorégraphie du puck
 * (pauses sur chaque marqueur, décélération/réaccélération), balises GR,
 * marqueurs qui réagissent, HUD et carte de stats. La boucle `animate()`
 * de motion est remplacée par un scalaire `progress` dérivé de la frame.
 */

const VIEW_W = 280;
const VIEW_H = 606;

const TRAIL_PATH =
  "M 44 550 C 96 508 62 458 102 424 S 158 376 150 330 S 102 272 128 230 S 200 190 210 146 S 192 90 232 56";

const CONTOUR_PATHS = [
  "M -20 104 C 60 84 96 138 166 128 S 266 74 300 84",
  "M -20 148 C 66 128 100 182 170 172 S 270 118 300 128",
  "M -20 192 C 70 172 104 226 174 216 S 274 162 300 172",
  "M -20 240 C 64 222 108 274 178 264 S 272 212 300 222",
  "M -20 290 C 60 270 112 324 182 314 S 272 260 300 270",
  "M -20 344 C 66 324 112 376 182 366 S 276 314 300 324",
  "M -20 396 C 70 376 112 430 182 420 S 282 366 300 376",
  "M -20 444 C 66 424 116 476 186 466 S 280 414 300 424",
  "M -20 490 C 70 470 122 524 192 514 S 282 462 300 472",
  "M -20 540 C 70 520 126 572 196 562 S 286 512 300 522",
];

/** Bosquets discrets du fond de carte (petits sapins inkFaint). */
const BOSQUETS: [number, number][] = [
  [36, 180],
  [230, 250],
  [60, 350],
  [246, 420],
  [190, 520],
  [80, 120],
];

const TRAIL_KM = 12.4;
/** Rayon (fraction du tracé) où un marqueur réagit au passage du puck. */
const NEAR = 0.045;

const MARKERS: { at: number; label: string; icon: NomIcone }[] = [
  { at: 0.28, label: "Ma tente", icon: "tente" },
  { at: 0.55, label: "Point d'eau", icon: "eau" },
  { at: 0.79, label: "Mes amis", icon: "groupe" },
];

/**
 * Progression avec pauses : le puck décélère sur chaque marqueur, marque un
 * arrêt, réaccélère — la chorégraphie validée du site, en version scalaire.
 * `t` ∈ [0,1] (temps normalisé) → progression ∈ [0,1] le long du tracé.
 */
export function progressionAvecPauses(t: number): number {
  // Keyframes : [0, m1, m1, m2, m2, m3, m3, 1] avec pauses de duréePause.
  const valeurs = [0, ...MARKERS.flatMap(({ at }) => [at, at]), 1];
  const dureeMarche = 1;
  const dureePause = 0.14;
  const total = dureeMarche + MARKERS.length * dureePause;
  const temps = valeurs.map((v, i) => {
    const pausesEcoulees = Math.floor(i / 2);
    return (v * dureeMarche + pausesEcoulees * dureePause) / total;
  });
  // Easing par segment : easeInOut en marche, linéaire (sans effet) en pause.
  for (let i = 0; i < valeurs.length - 1; i++) {
    const t0 = temps[i]!;
    const t1 = temps[i + 1]!;
    if (t <= t1 || i === valeurs.length - 2) {
      const local = Math.max(0, Math.min(1, (t - t0) / (t1 - t0 || 1)));
      const ease =
        i % 2 === 0 ? Easing.bezier(0.42, 0, 0.58, 1)(local) : local;
      return valeurs[i]! + (valeurs[i + 1]! - valeurs[i]!) * ease;
    }
  }
  return 1;
}

const longueur = getLength(TRAIL_PATH);

/** Point et cap du puck à une progression donnée. */
export function puckA(progress: number): { x: number; y: number; angle: number } {
  const pt = getPointAtLength(TRAIL_PATH, progress * longueur) ?? { x: 44, y: 550 };
  const tan = getTangentAtLength(TRAIL_PATH, Math.min(longueur, progress * longueur + 1)) ?? {
    x: 1,
    y: 0,
  };
  return { x: pt.x, y: pt.y, angle: (Math.atan2(tan.y, tan.x) * 180) / Math.PI };
}

export const positionsMarqueurs = MARKERS.map(({ at }) => {
  const pt = getPointAtLength(TRAIL_PATH, at * longueur) ?? { x: 0, y: 0 };
  return { x: pt.x, y: pt.y };
});

/**
 * L'écran seul (sans coque) — pensé pour être posé sur un canvas géant et
 * traversé par la Camera. `progress` pilote le puck ; `traceDessinee`
 * (0→1) rejoue l'auto-dessin du tracé ; `alerte` affiche le chip
 * d'écart hors-tracé (point bonus).
 */
export const EcranGuidage: React.FC<{
  progress: number;
  traceDessinee?: number;
  alerte?: number;
  echelle?: number;
}> = ({ progress, traceDessinee = 1, alerte = 0, echelle = 1 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = puckA(progress);
  const actif = MARKERS.findIndex(({ at }) => Math.abs(progress - at) < NEAR);
  const restant = ((1 - progress) * TRAIL_KM).toFixed(1).replace(".", ",");
  const pulse = Math.sin((frame / fps) * Math.PI * 2 * 0.42);

  return (
    <div
      style={{
        position: "relative",
        width: VIEW_W * echelle,
        height: VIEW_H * echelle,
        backgroundColor: CLAIR.paper,
        overflow: "hidden",
        fontFamily: ARCHIVO,
      }}>
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
        aria-hidden>
        <g fill="none" stroke={CLAIR.inkFaint} strokeOpacity={0.28} strokeWidth={1.1}>
          {CONTOUR_PATHS.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>

        {/* Bosquets : paires de sapins minuscules, texture de carte topo */}
        <g fill={CLAIR.inkFaint} fillOpacity={0.4}>
          {BOSQUETS.map(([x, y]) => (
            <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
              <polygon points="0,-7 -4,1 4,1" />
              <polygon points="8,-5 4.5,2 11.5,2" />
            </g>
          ))}
        </g>

        {/* Départ du sentier */}
        <circle cx={44} cy={550} r={6} fill={CLAIR.ink} />
        <circle cx={44} cy={550} r={2.5} fill={CLAIR.paper} />

        {/* Tracé — auto-dessin via dasharray */}
        <path
          d={TRAIL_PATH}
          stroke={CLAIR.trace}
          strokeWidth={4}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={longueur}
          strokeDashoffset={longueur * (1 - traceDessinee)}
        />

        {/* Arrivée */}
        <circle
          cx={232}
          cy={56}
          r={6}
          fill={CLAIR.paper}
          stroke={CLAIR.trace}
          strokeWidth={2.5}
        />

        {/* Balises GR peintes le long du sentier */}
        {(
          [
            [168, 300],
            [98, 468],
          ] as const
        ).map(([x, y]) => (
          <g key={x} transform={`translate(${x} ${y})`}>
            <rect width={15} height={5} rx={1} fill={CLAIR.paperRaised} />
            <rect y={5} width={15} height={5} rx={1} fill={CLAIR.blaze} />
          </g>
        ))}

        {/* Anneaux ripple sur le marqueur actif */}
        {positionsMarqueurs.map((pos, i) => {
          if (actif !== i) return null;
          const cycle = (frame % 33) / 33;
          return (
            <circle
              key={i}
              cx={pos.x}
              cy={pos.y}
              r={12 * (0.5 + cycle * 1.4)}
              fill="none"
              stroke={CLAIR.blaze}
              strokeWidth={2}
              opacity={0.42 * (1 - cycle)}
            />
          );
        })}

        {/* Puck : halo pulsant + disque + flèche de cap */}
        <g transform={`translate(${p.x} ${p.y}) rotate(${p.angle})`}>
          <circle
            r={13 * (1.07 + pulse * 0.22)}
            fill={CLAIR.trace}
            opacity={0.2 + Math.abs(pulse) * 0.1}
          />
          <circle r={7} fill={CLAIR.paperRaised} stroke={CLAIR.trace} strokeWidth={2.5} />
          <path d="M 12 0 L 2 5 L 2 -5 Z" fill={CLAIR.trace} />
        </g>
      </svg>

      {/* Marqueurs posés pendant la sortie */}
      {positionsMarqueurs.map((pos, i) => {
        const m = MARKERS[i]!;
        const estActif = actif === i;
        return (
          <div
            key={m.label}
            style={{
              position: "absolute",
              left: `${(pos.x / VIEW_W) * 100}%`,
              top: `${(pos.y / VIEW_H) * 100}%`,
              transform: `translate(-50%, -150%) scale(${estActif ? 1.15 : 1})`,
              display: "inline-flex",
              alignItems: "center",
              gap: 3 * echelle,
              whiteSpace: "nowrap",
              borderRadius: 999,
              border: `${1 * echelle}px solid ${estActif ? CLAIR.blaze : CLAIR.contour}`,
              backgroundColor: CLAIR.paperRaised,
              color: estActif ? CLAIR.blaze : CLAIR.ink,
              padding: `${1.5 * echelle}px ${5 * echelle}px`,
              fontSize: 8 * echelle,
              fontWeight: 600,
            }}>
            <Icone nom={m.icon} taille={9 * echelle} couleur="currentColor" />
            {m.label}
          </div>
        );
      })}

      {/* Chip d'alerte hors-tracé — `alerte` arrive déjà en ressort de la
          scène : le chip CLAQUE (dépasse 1 puis se tasse). */}
      {alerte > 0.01 ? (
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "18%",
            transform: `translate(-50%, 0) scale(${0.55 + 0.45 * alerte})`,
            opacity: Math.min(1, alerte * 2.5),
            display: "inline-flex",
            alignItems: "center",
            gap: 4 * echelle,
            whiteSpace: "nowrap",
            borderRadius: 8 * echelle,
            border: `${1.2 * echelle}px solid ${CLAIR.blaze}`,
            backgroundColor: CLAIR.paperRaised,
            color: CLAIR.blaze,
            padding: `${4 * echelle}px ${7 * echelle}px`,
            fontSize: 8.5 * echelle,
            fontWeight: 700,
          }}>
          <Icone nom="alerte" taille={12 * echelle} couleur="currentColor" />
          Vous vous écartez du tracé — 52 m
        </div>
      ) : null}

      {/* Bandeau haut : sentier en cours + état du guidage */}
      <div
        style={{
          position: "absolute",
          left: 12 * echelle,
          right: 12 * echelle,
          top: 36 * echelle,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8 * echelle,
        }}>
        <span
          style={{
            borderRadius: 999,
            border: `${1 * echelle}px solid ${CLAIR.contour}`,
            backgroundColor: CLAIR.paperRaised,
            padding: `${5 * echelle}px ${12 * echelle}px`,
            fontSize: 11 * echelle,
            fontWeight: 700,
            color: CLAIR.ink,
          }}>
          Grand Balcon Sud
        </span>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 5 * echelle,
            borderRadius: 999,
            border: `${1 * echelle}px solid ${CLAIR.contour}`,
            backgroundColor: CLAIR.paperRaised,
            padding: `${5 * echelle}px ${10 * echelle}px`,
            fontSize: 10 * echelle,
            fontWeight: 500,
            color: CLAIR.inkSoft,
          }}>
          <span
            style={{
              width: 8 * echelle,
              height: 8 * echelle,
              borderRadius: "50%",
              backgroundColor: CLAIR.blaze,
              boxShadow: `0 0 0 ${(2 + Math.abs(pulse) * 3) * echelle}px rgba(192,51,27,0.18)`,
            }}
          />
          Guidage en cours
        </span>
      </div>

      {/* Carte de stats : le « Restant » décompte en direct */}
      <div
        style={{
          position: "absolute",
          left: 12 * echelle,
          right: 12 * echelle,
          bottom: 12 * echelle,
          display: "grid",
          gridTemplateColumns: "1fr 1fr 1fr",
          gap: 4 * echelle,
          borderRadius: 16 * echelle,
          border: `${1 * echelle}px solid ${CLAIR.contour}`,
          backgroundColor: CLAIR.paperRaised,
          padding: 12 * echelle,
        }}>
        {(
          [
            ["Restant", `${restant} km`],
            ["Cap", "NE"],
            ["Temps", "1 h 42"],
          ] as const
        ).map(([label, valeur]) => (
          <div
            key={label}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 2 * echelle,
            }}>
            <span
              style={{
                fontSize: 8.5 * echelle,
                fontWeight: 500,
                textTransform: "uppercase",
                letterSpacing: "0.12em",
                color: CLAIR.inkFaint,
              }}>
              {label}
            </span>
            <span
              style={{
                fontSize: 13 * echelle,
                fontWeight: 700,
                color: CLAIR.ink,
                fontVariantNumeric: "tabular-nums",
              }}>
              {valeur}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export { VIEW_W, VIEW_H };
