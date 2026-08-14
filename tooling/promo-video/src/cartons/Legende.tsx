import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { reperes, plan, type Plan } from "../durees";
import { ARCHIVO, FRAUNCES } from "../fontes";
import { CLAIR } from "../theme";

/**
 * Les légendes de la V12 : UNE ligne discrète à la fois, en continu —
 * elles nomment ce que l'écran montre, les captures portent le récit.
 * Couche fixe (frames absolues). Le plan CTA gère ses propres textes.
 */

interface Ligne {
  planId: string;
  texte: string;
  /** Sous-ligne (caveat) affichée plus petit DANS la même pastille —
   * garde le tout au-dessus de la safe zone basse. */
  sous?: string;
  /** Fenêtre locale au plan (frames). */
  debut: number;
  fin: number;
}

const LIGNES: readonly Ligne[] = [
  { planId: "foret", texte: "La montagne, sans réseau ni hasard.", debut: 14, fin: 99 },
  { planId: "preparer", texte: "4 000 sentiers, déjà sur le terrain.", debut: 8, fin: 84 },
  { planId: "signature", texte: "Le dénivelé, en temps réel.", debut: 10, fin: 84 },
  { planId: "meteo", texte: "Météo montagne. Consultable hors ligne.", debut: 8, fin: 69 },
];

export const Legendes: React.FC<{ plans: readonly Plan[] }> = ({ plans }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const vertical = height > width;
  const taille = width * (vertical ? 0.038 : 0.024);

  for (const ligne of LIGNES) {
    const p = plan(plans, ligne.planId);
    if (!p) continue;
    const local = frame - p.debut;
    // La fenêtre se clampe sur la durée réelle (cut 15 s : plans écourtés).
    const fin = Math.min(ligne.fin, p.duree - 6);
    if (local < ligne.debut || local > fin) continue;
    const entree = interpolate(local, [ligne.debut, ligne.debut + 10], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const sortie = interpolate(local, [fin - 8, fin], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    return (
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: height * (vertical ? 0.165 : 0.1),
          display: "flex",
          justifyContent: "center",
          opacity: Math.min(entree, sortie),
          transform: `translateY(${(1 - entree) * 10}px)`,
          pointerEvents: "none",
        }}>
        <span
          style={{
            display: "inline-block",
            textAlign: "center",
            fontFamily: ARCHIVO,
            fontWeight: 600,
            fontSize: taille,
            letterSpacing: "0.01em",
            color: CLAIR.ink,
            backgroundColor: "rgba(255,253,246,0.82)",
            borderRadius: taille * 0.55,
            padding: `${taille * 0.32}px ${taille * 0.8}px`,
          }}>
          {ligne.texte}
          {ligne.sous ? (
            <span
              style={{
                display: "block",
                fontWeight: 400,
                fontSize: taille * 0.62,
                color: CLAIR.inkSoft,
                marginTop: taille * 0.18,
              }}>
              {ligne.sous}
            </span>
          ) : null}
        </span>
      </div>
    );
  }
  return null;
};

/**
 * Wordmark discret en haut de cadre, présent DÈS LA FRAME 0 (vignette de
 * feed brandée — leçon V11). Il s'efface pendant le plein cadre de la météo
 * et revient au plan suivant (sommet sur le montage principal, cta sur le
 * cut 15 s).
 */
export const Wordmark: React.FC<{ plans: readonly Plan[] }> = ({ plans }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const vertical = height > width;
  // Même base que le CTA (plans/PlanCta.tsx) : en 16:9 `width` (1920) est
  // ~1,8× la largeur d'un cadre 9:16 de même hauteur, ce qui faisait rendre
  // le wordmark plus gros que le mot-symbole héros du CTA (hiérarchie
  // inversée sur l'image de fin, cf. revue finale I1). En 9:16 `base =
  // width`, inchangé.
  const base = vertical ? width : (height * 9) / 16;
  const r = reperes(plans);
  const meteo = plan(plans, "meteo");
  const apres = plans.find((p) => meteo && p.debut > meteo.debut);
  const opacite =
    meteo && apres
      ? interpolate(
          frame,
          [r.tonnerre - 24, r.tonnerre - 4, apres.debut - 1, apres.debut + 8],
          [1, 0, 0, 1],
          { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
        )
      : 1;
  return (
    <div
      style={{
        position: "absolute",
        top: height * 0.078,
        left: 0,
        right: 0,
        textAlign: "center",
        fontFamily: FRAUNCES,
        fontWeight: 900,
        fontSize: base * 0.036,
        color: CLAIR.ink,
        opacity: opacite,
        pointerEvents: "none",
      }}>
      En Plein Air
    </div>
  );
};
