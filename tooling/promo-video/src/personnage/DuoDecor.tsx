import { interpolate, useCurrentFrame } from "remotion";
import { CLAIR } from "../theme";
import { Randonneur } from "./Randonneuse";

/**
 * Le duo en DÉCOR d'une scène UI : petits, discrets, mais toujours en train
 * de faire une action qui fait écho à la feature montrée.
 *
 * - "marche"      : traversée lente (étapes, transitions) ;
 * - "consulte"    : arrêtés, elle tient le téléphone, lui regarde (guidage,
 *                   hors-ligne, GPX) ;
 * - "scrute-ciel" : de dos, plantés, ils regardent en l'air (météo) ;
 * - "inventaire"  : sac posé au sol, elle accroupie devant, lui debout —
 *                   ils vérifient leurs affaires (checklist).
 */

export type ActionDuo = "marche" | "consulte" | "scrute-ciel" | "inventaire";

/** Sac à dos posé au sol, ouvert : l'inventaire est en cours. */
function SacAuSol({ h }: { h: number }) {
  return (
    <svg viewBox="0 0 60 60" width={h} height={h} aria-hidden>
      <rect x={14} y={16} width={32} height={40} rx={11} fill={CLAIR.blaze} />
      <path d="M 14 30 L 46 30" stroke="#8a2413" strokeWidth={3} strokeOpacity={0.5} />
      <rect x={22} y={38} width={16} height={12} rx={4} fill="#8a2413" opacity={0.35} />
      {/* Rabat ouvert, posé vers l'avant */}
      <path
        d="M 14 20 C 8 16, 4 20, 6 26 C 8 30, 12 28, 14 24 Z"
        fill={CLAIR.blaze}
        opacity={0.85}
      />
    </svg>
  );
}

export const DuoDecor: React.FC<{
  action: ActionDuo;
  /** Hauteur des personnages en px. */
  hauteur: number;
  /** Progression 0→1 de la traversée (action "marche" seulement). */
  progression?: number;
  opacite?: number;
  miroir?: boolean;
}> = ({ action, hauteur, progression = 0.5, opacite = 0.55, miroir = false }) => {
  const frame = useCurrentFrame();
  // Le téléphone se lève doucement à l'arrivée dans la pose "consulte".
  const pTel = interpolate(frame % 1000, [0, 14], [0.7, 1], {
    extrapolateRight: "clamp",
  });
  void progression;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-end",
        opacity: opacite,
        transform: miroir ? "scaleX(-1)" : undefined,
      }}>
      {action === "marche" ? (
        <>
          <Randonneur qui="homme" pose="marche" hauteur={hauteur} dephasage={12} />
          <div style={{ marginLeft: -hauteur * 0.22 }}>
            <Randonneur qui="femme" pose="marche" hauteur={hauteur * 0.94} />
          </div>
        </>
      ) : action === "consulte" ? (
        <>
          {/* Lui, tourné vers elle (miroir), regarde par-dessus l'épaule */}
          <div style={{ transform: "scaleX(-1)" }}>
            <Randonneur qui="homme" pose="contemplation" hauteur={hauteur} dephasage={9} />
          </div>
          <div style={{ marginLeft: -hauteur * 0.3 }}>
            <Randonneur
              qui="femme"
              pose="sort-telephone"
              progression={pTel}
              hauteur={hauteur * 0.94}
            />
          </div>
        </>
      ) : action === "scrute-ciel" ? (
        <>
          {/* De dos, penchés en arrière : ils regardent le ciel */}
          <div style={{ transform: "rotate(-4deg)", transformOrigin: "50% 100%" }}>
            <Randonneur qui="homme" pose="contemplation" hauteur={hauteur} dephasage={9} />
          </div>
          <div
            style={{
              marginLeft: -hauteur * 0.24,
              transform: "rotate(-5deg)",
              transformOrigin: "50% 100%",
            }}>
            <Randonneur qui="femme" pose="contemplation" hauteur={hauteur * 0.94} />
          </div>
        </>
      ) : (
        <>
          {/* Inventaire : elle accroupie devant le sac ouvert, lui debout */}
          <Randonneur qui="homme" pose="contemplation" hauteur={hauteur} dephasage={9} />
          <div style={{ marginLeft: -hauteur * 0.14, marginBottom: -hauteur * 0.01 }}>
            <SacAuSol h={hauteur * 0.34} />
          </div>
          <div style={{ marginLeft: -hauteur * 0.1, transform: "scaleX(-1)" }}>
            <Randonneur qui="femme" pose="assise" hauteur={hauteur * 0.8} />
          </div>
        </>
      )}
    </div>
  );
};
