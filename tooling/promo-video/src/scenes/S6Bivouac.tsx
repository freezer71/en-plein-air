import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { ARCHIVO } from "../fontes";
import { CielEtoile } from "../nature/CielEtoile";
import { Randonneur } from "../personnage/Randonneuse";
import { SOMBRE } from "../theme";
import { Contours } from "../ui/Contours";
import { Icone } from "../ui/icones";
import { PanneauBivouac } from "../ui/Panneaux";
import type { Scene } from "./types";

const COULEURS_NUIT_ELLE = {
  corps: "#31413a",
  corpsClair: "#3d5247",
  corpsFonce: "#28362f",
  sac: SOMBRE.blaze,
  accessoire: SOMBRE.inkSoft,
  ecran: SOMBRE.paperRaised,
};
const COULEURS_NUIT_LUI = {
  corps: "#3a4c40",
  corpsClair: "#46594c",
  corpsFonce: "#2e3d34",
  sac: SOMBRE.blaze,
  accessoire: SOMBRE.inkSoft,
  ecran: SOMBRE.paperRaised,
};

/**
 * CH6 — bivouac, UI PLEIN CADRE de nuit : le panneau (tracé, spots, fiche
 * pente/eau) remplit l'écran sur un ciel étoilé discret, Ken Burns lent.
 * Caveat réglementaire obligatoire à l'écran.
 */
export const S6Bivouac: Scene = ({ chapitre, format }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const vertical = format === "9x16";

  const entree = interpolate(frame, [4, 50], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const fiche = interpolate(frame, [52, 68], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const caveat = interpolate(frame, [chapitre.duree - 58, chapitre.duree - 44], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const punch = interpolate(frame, [0, 9], [1.09, 1], { extrapolateRight: "clamp" });
  const kenburns = 1 + (frame / chapitre.duree) * 0.05;
  const echelle = ((vertical ? width * 0.96 : width * 0.46) / 440) * punch * kenburns;

  return (
    <AbsoluteFill style={{ backgroundColor: SOMBRE.paper }}>
      <Contours couleur={SOMBRE.inkFaint} opacite={0.14} epaisseur={1.3} />
      {/* Ciel étoilé en fond, discret sous l'UI */}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
        style={{ position: "absolute", inset: 0 }}
        aria-hidden>
        <CielEtoile
          largeur={width}
          hauteur={height}
          opacite={0.4}
          frame={frame}
          etoileFilanteA={104}
          voieLactee={0.6}
        />
      </svg>
      {/* Le panneau bivouac plein cadre */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          paddingBottom: vertical ? height * 0.06 : 0,
        }}>
        <div style={{ transform: `scale(${echelle})` }}>
          <PanneauBivouac pal={SOMBRE} entree={entree} fiche={fiche} />
        </div>
      </div>
      {/* Décor : le camp SE MONTE — la tente se dessine trait à trait
          (comme si le duo la montait), la porte s'éclaire, ils s'assoient. */}
      {(() => {
        const montage = interpolate(frame, [10, 42], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
        const assis = interpolate(frame, [40, 54], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
        return (
          <div
            style={{
              position: "absolute",
              right: width * 0.03,
              bottom: height * 0.085,
              display: "flex",
              alignItems: "flex-end",
              opacity: 0.75,
            }}>
            <div style={{ opacity: assis }}>
              <Randonneur qui="femme" pose="assise" hauteur={height * 0.075} couleurs={COULEURS_NUIT_ELLE} />
            </div>
            <svg viewBox="0 0 24 24" width={height * 0.06} height={height * 0.06} aria-hidden
              style={{ margin: `0 ${-height * 0.008}px` }}>
              {["M3 20 L21 20", "M12 3.5 L4.5 20", "M12 3.5 L19.5 20", "M9 20 L12 12.5 L15 20"].map((d) => (
                <path key={d} d={d} stroke={SOMBRE.ink} strokeWidth={1.6}
                  strokeLinecap="round" strokeLinejoin="round" fill="none"
                  strokeDasharray={44} strokeDashoffset={44 * (1 - montage)} />
              ))}
              <path d="M9 20 L12 12.5 L15 20 Z" fill={SOMBRE.blaze}
                opacity={assis * (0.25 + Math.sin(frame / 9) * 0.08)} />
            </svg>
            <div style={{ opacity: assis }}>
              <Randonneur qui="homme" pose="assise" hauteur={height * 0.075} miroir dephasage={15}
                couleurs={COULEURS_NUIT_LUI} />
            </div>
          </div>
        );
      })()}
      {/* Caveat réglementaire — obligatoire */}
      <div
        style={{
          position: "absolute",
          bottom: vertical ? height * 0.045 : 24,
          width: "100%",
          display: "flex",
          justifyContent: "center",
          opacity: caveat,
        }}>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            borderRadius: 999,
            border: `1px solid ${SOMBRE.contour}`,
            backgroundColor: SOMBRE.paperRaised,
            padding: "10px 18px",
            fontFamily: ARCHIVO,
            fontSize: Math.round(width * 0.0155),
            color: SOMBRE.inkSoft,
          }}>
          <Icone nom="alerte" taille={Math.round(width * 0.017)} couleur={SOMBRE.inkSoft} />
          Vérifiez toujours la réglementation locale.
        </span>
      </div>
    </AbsoluteFill>
  );
};
