import { COQUE } from "../theme";
import type { Pose } from "./poses";

/** Ratio hauteur/largeur de la coque (proche iPhone 16 Pro). */
export const RATIO_COQUE = 2.16;

/**
 * Épaisseur du liseré de coque autour de l'écran, en fraction de la
 * largeur. La coque est en `box-sizing: border-box` : le liseré est un
 * `padding` PRIS SUR la largeur, donc l'écran réellement visible mesure
 * `largeur * (1 - 2 * LISERE)` sur `largeur * (RATIO_COQUE - 2 * LISERE)`.
 * Exporté parce que la station orage en dérive son échelle plein cadre.
 */
export const LISERE = 0.018;

/** Dimensions de l'écran visible pour une largeur de coque donnée. */
export function tailleEcran(largeur: number): { largeur: number; hauteur: number } {
  return {
    largeur: largeur * (1 - 2 * LISERE),
    hauteur: largeur * (RATIO_COQUE - 2 * LISERE),
  };
}

/**
 * L'iPhone 3D façon keynote — CSS pur (perspective + rotations), pas de
 * three.js. Coque encre, Dynamic Island, reflet fixe, ombres portées en
 * box-shadow étagés (PAS de filter CSS). L'écran (children, en général
 * <Ecran/>) est rogné au borderRadius intérieur.
 */
export const Telephone: React.FC<{
  pose: Pose;
  /** Largeur de la coque en px du cadre. */
  largeur: number;
  children: React.ReactNode;
}> = ({ pose, largeur, children }) => {
  const hauteur = largeur * RATIO_COQUE;
  const lisere = largeur * LISERE;
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        perspective: 1500,
        perspectiveOrigin: "50% 45%",
        pointerEvents: "none",
      }}>
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: largeur,
          height: hauteur,
          transform:
            `translate(-50%, -50%) translate(${pose.x}px, ${pose.y}px) ` +
            `scale(${pose.echelle}) rotateX(${pose.rotX}deg) ` +
            `rotateY(${pose.rotY}deg) rotateZ(${pose.rotZ}deg)`,
          borderRadius: largeur * 0.16,
          background: COQUE,
          padding: lisere,
          boxShadow:
            "0 8px 18px rgba(29,36,30,0.18), 0 30px 60px rgba(29,36,30,0.22), " +
            "0 60px 120px rgba(29,36,30,0.14)",
        }}>
        <div
          style={{
            width: "100%",
            height: "100%",
            borderRadius: largeur * 0.145,
            overflow: "hidden",
            position: "relative",
            background: "#0b0f0c",
          }}>
          {children}
          {/* Dynamic Island */}
          <div
            style={{
              position: "absolute",
              top: largeur * 0.028,
              left: "50%",
              transform: "translateX(-50%)",
              width: largeur * 0.24,
              height: largeur * 0.062,
              borderRadius: 999,
              background: "#050705",
            }}
          />
          {/* Reflet fixe de la vitre */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                "linear-gradient(115deg, rgba(255,253,246,0.10) 0%, " +
                "rgba(255,253,246,0.03) 30%, rgba(255,253,246,0) 55%)",
            }}
          />
        </div>
      </div>
    </div>
  );
};
