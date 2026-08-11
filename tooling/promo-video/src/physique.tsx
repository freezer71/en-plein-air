import { spring } from "remotion";

/**
 * Le vocabulaire de POIDS partagé par toute la vidéo : ressorts nommés,
 * secousses d'impact caméra, ondes de choc. Aucun élément n'entre plus en
 * fondu linéaire — tout claque, tombe, rebondit ou se tasse.
 *
 * Jamais importé par durees.ts (qui doit rester chargeable par Node nu).
 */

/** Claqué : dépasse la cible (~8 %) puis se tasse — entrées d'UI. */
export const CLAQUE = { damping: 14, stiffness: 190, mass: 1 } as const;
/** Masse lourde : arrivée lente qui s'écrase — cadrages, gros panneaux. */
export const LOURD = { damping: 16, stiffness: 75, mass: 1.7 } as const;
/** Chute avec gravité : dépasse franchement et rebondit — objets qui tombent. */
export const REBOND = { damping: 10, stiffness: 130, mass: 1.2 } as const;
/** Coup de tampon : raide, s'enfonce puis remonte — coches, badges. */
export const TAMPON = { damping: 14, stiffness: 280, mass: 0.9 } as const;

/** Ressort CLAQUE décalé — l'entrée standard d'une ligne d'UI. */
export function claque(frame: number, fps: number, delai = 0): number {
  return spring({ frame: frame - delai, fps, config: CLAQUE });
}

/**
 * Pose « avec poids » : l'élément monte de 30 px, dépasse légèrement sa
 * place (le ressort passe au-dessus de 1) puis se tasse dessus.
 */
export const poser = (r: number): React.CSSProperties => ({
  opacity: Math.min(1, r * 1.7),
  transform: `translateY(${(1 - r) * 30}px) scale(${0.95 + r * 0.05})`,
});

/**
 * Secousse d'impact : oscillation amortie déclenchée à `depart` (≈0,8 s).
 * Retourne un scalaire ±amplitude à appliquer en translateY/rotate — donne
 * une masse à la caméra quand quelque chose atterrit dans le cadre.
 */
export function secousse(frame: number, depart: number, amplitude = 1): number {
  const t = frame - depart;
  if (t < 0 || t > 30) return 0;
  return amplitude * Math.exp(-t / 5.2) * Math.sin(t * 1.05);
}

/** Somme de secousses — plusieurs impacts dans une même scène. */
export function secousses(
  frame: number,
  departs: readonly number[],
  amplitude = 1,
): number {
  return departs.reduce((s, d) => s + secousse(frame, d, amplitude), 0);
}

/** Déroulé easeOutCubic borné entre deux frames (tracés qui se dessinent). */
export function deroule(frame: number, f0: number, f1: number): number {
  const t = Math.max(0, Math.min(1, (frame - f0) / (f1 - f0)));
  return 1 - Math.pow(1 - t, 3);
}

// ── Le FIL ROUGE du montage : la plongée blaze. ─────────────────────────────
// Chaque coupe traverse un élément chaud (soleil, pastille, puck…) : la
// scène sortante ACCÉLÈRE en zoom vers lui et passe dans un voile or/blaze ;
// la scène entrante en émerge. Le montage devient une seule descente
// continue au lieu d'une suite de cartons.

/** Zoom d'ENTRÉE : la scène émerge de la plongée (échelle log, décélère). */
export function plongeeEntree(frame: number, n = 10, facteur = 2.6): number {
  const t = Math.max(0, Math.min(1, frame / n));
  const p = 1 - Math.pow(1 - t, 2.4);
  return Math.exp(Math.log(facteur) * (1 - p));
}

/** Zoom de SORTIE : accélère vers l'élément blaze juste avant la coupe. */
export function plongeeSortie(
  frame: number,
  duree: number,
  n = 9,
  facteur = 3.2,
): number {
  const t = Math.max(0, Math.min(1, (frame - (duree - n)) / n));
  return Math.exp(Math.log(facteur) * Math.pow(t, 2.3));
}

/** Opacité du voile chaud à l'entrée (se dissipe sur les premières frames). */
export function voileEntree(frame: number, n = 5): number {
  return Math.max(0, 1 - frame / n) * 0.97;
}

/** Opacité du voile chaud en sortie (monte sur les dernières frames). */
export function voileSortie(frame: number, duree: number, n = 4): number {
  return Math.max(0, Math.min(1, (frame - (duree - n - 1)) / n)) * 0.97;
}

/** Le voile or → blaze traversé à chaque plongée. */
export const VoileBlaze: React.FC<{ opacite: number }> = ({ opacite }) =>
  opacite <= 0.004 ? null : (
    <div
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        background:
          "radial-gradient(circle at 50% 50%, rgba(238,194,92,0.98) 0%, rgba(228,89,63,0.97) 55%, rgba(192,51,27,0.98) 100%)",
        opacity: opacite,
      }}
    />
  );

/**
 * Onde de choc : anneau qui s'étend depuis le centre du parent (à poser
 * dans un conteneur `position: relative`) puis s'évanouit. Ponctue les
 * impacts — allumage météo, coche tamponnée, badge CTA.
 */
export const Onde: React.FC<{
  frame: number;
  depart: number;
  couleur: string;
  /** Diamètre final (px, avant l'échelle du parent). */
  taille: number;
  epaisseur?: number;
  duree?: number;
}> = ({ frame, depart, couleur, taille, epaisseur = 5, duree = 22 }) => {
  const t = (frame - depart) / duree;
  if (t <= 0 || t >= 1) return null;
  const ease = 1 - Math.pow(1 - t, 3);
  const d = taille * (0.15 + 0.85 * ease);
  return (
    <div
      style={{
        position: "absolute",
        left: "50%",
        top: "50%",
        width: d,
        height: d,
        marginLeft: -d / 2,
        marginTop: -d / 2,
        borderRadius: "50%",
        border: `${Math.max(0.5, epaisseur * (1 - t * 0.7))}px solid ${couleur}`,
        opacity: (1 - t) * 0.8,
        pointerEvents: "none",
      }}
    />
  );
};
