import { useCurrentFrame, useVideoConfig } from "remotion";
import { CHAPITRES, FENETRES_VO } from "../durees";
import { ARCHIVO } from "../fontes";
import { SCRIPT_VO } from "../vo-script";

/**
 * Sous-titres cinétiques mot-à-mot — la vidéo doit se lire SANS le son
 * (usage réseaux sociaux). Chaque clip VO affiche sa phrase pendant sa
 * fenêtre, les mots claquent un à un au rythme estimé de la voix.
 * Couche fixe AU-DESSUS de tout le montage (jamais sous la caméra).
 */
export const SousTitres: React.FC = () => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();

  const fenetre = FENETRES_VO.find((f) => frame >= f.debutF - 2 && frame <= f.finF + 8);
  if (!fenetre) return null;
  const ligne = SCRIPT_VO.find((l) => l.slug === fenetre.slug);
  if (!ligne) return null;

  // Le chapitre porteur est-il sombre ? (couleur du bandeau)
  const chap = CHAPITRES.find((c) => c.id === fenetre.chapitreId);
  const sombre =
    chap?.mode === "encre" || chap?.mode === "aube" || chap?.mode === "crepuscule";

  const mots = ligne.texte.split(" ");
  // Répartition des mots sur la fenêtre : proportionnelle à leur longueur.
  const totalCar = mots.reduce((somme, m) => somme + m.length + 1, 0);
  const dureeF = fenetre.finF - fenetre.debutF;
  let curseur = fenetre.debutF;
  const departs = mots.map((m) => {
    const depart = curseur;
    curseur += ((m.length + 1) / totalCar) * dureeF;
    return depart;
  });

  const taille = width * 0.036;

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: height * 0.145,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
      }}>
      <div
        style={{
          maxWidth: width * 0.86,
          textAlign: "center",
          fontFamily: ARCHIVO,
          fontWeight: 700,
          fontSize: taille,
          lineHeight: 1.45,
          color: sombre ? "#e9e6da" : "#1e3a2b",
          // Backdrop pilule : lisible quel que soit le fond traversé.
          backgroundColor: sombre ? "rgba(13,18,15,0.55)" : "rgba(255,253,246,0.72)",
          borderRadius: taille * 0.55,
          padding: `${taille * 0.18}px ${taille * 0.6}px`,
          boxDecorationBreak: "clone",
        }}>
        {mots.map((mot, i) => {
          const depart = departs[i]!;
          // Les mots pas encore commencés ne sont PAS rendus : la pilule
          // grandit mot à mot (style karaoké), jamais de fond vide.
          if (frame < depart - 1) return null;
          const p = Math.max(0, Math.min(1, (frame - depart) / 4));
          const estCourant =
            frame >= depart && (i === mots.length - 1 || frame < departs[i + 1]!);
          return (
            <span
              key={i}
              style={{
                display: "inline-block",
                whiteSpace: "pre",
                opacity: p,
                transform: `translateY(${(1 - p) * 10}px) scale(${0.9 + p * 0.1})`,
                color: estCourant ? (sombre ? "#e4593f" : "#c0331b") : undefined,
              }}>
              {mot}
              {i < mots.length - 1 ? " " : ""}
            </span>
          );
        })}
      </div>
    </div>
  );
};
