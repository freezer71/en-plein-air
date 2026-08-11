import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { CHAPITRES, type Chapitre } from "../durees";
import { ARCHIVO, FRAUNCES } from "../fontes";
import { Icone, type NomIcone } from "../ui/icones";

/**
 * Lignes éditoriales à l'écran — la vidéo est SANS voix : ces accroches
 * (celles, validées, de la landing) portent le message pendant les scènes
 * features. Pastille Fraunces élégante, mots qui claquent un à un, sortie
 * douce avant la coupe. Couche fixe au-dessus du montage.
 */

interface Ligne {
  chapitreId: string;
  texte: string;
  /** Étiquette de fonctionnalité affichée en haut (kicker). */
  kicker?: string;
  kickerIcone?: NomIcone;
  /** Fenêtre locale au chapitre (frames). */
  debut: number;
  fin: number;
  sombre: boolean;
}

const LIGNES: Ligne[] = [
  {
    chapitreId: "guidage",
    texte: "Une flèche qui suit le sentier, jamais le vol d'oiseau.",
    kicker: "Guidage GPS",
    kickerIcone: "navigation",
    debut: 14,
    fin: 168,
    sombre: false,
  },
  {
    chapitreId: "horsligne",
    texte: "Le réseau s'arrête. Pas votre randonnée.",
    kicker: "Hors ligne",
    kickerIcone: "satellite",
    debut: 8,
    fin: 122,
    sombre: false,
  },
  {
    chapitreId: "meteo",
    texte: "La météo du sentier, pas celle de la vallée.",
    kicker: "Météo d'altitude",
    kickerIcone: "soleil",
    debut: 10,
    fin: 113,
    sombre: false,
  },
  {
    chapitreId: "bivouac",
    texte: "Des emplacements suggérés, pas devinés.",
    kicker: "Bivouac",
    kickerIcone: "tente",
    debut: 10,
    fin: 132,
    sombre: true,
  },
  {
    chapitreId: "bonus",
    texte: "Trois jours découpés en étapes qui tiennent debout.",
    kicker: "Multi-jours",
    kickerIcone: "sentier",
    debut: 6,
    fin: 40,
    sombre: false,
  },
  {
    chapitreId: "bonus",
    texte: "La checklist du sac se génère toute seule.",
    kicker: "Checklist",
    kickerIcone: "sac",
    debut: 54,
    fin: 94,
    sombre: false,
  },
  {
    chapitreId: "bonus",
    texte: "Votre GPX devient un vrai sentier.",
    kicker: "Vos traces",
    kickerIcone: "document",
    debut: 108,
    fin: 148,
    sombre: false,
  },
];

export const LignesEditoriales: React.FC<{
  /** Montage affiché (défaut : le principal) — le cut 15 s a des chapitres
   * plus courts, les fenêtres se clampent sur leur durée. */
  chapitres?: readonly Chapitre[];
}> = ({ chapitres = CHAPITRES }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  for (const ligne of LIGNES) {
    const chap = chapitres.find((c) => c.id === ligne.chapitreId);
    if (!chap) continue;
    const local = frame - chap.debut;
    const fin = Math.min(ligne.fin, chap.duree - 10);
    if (local < ligne.debut || local > fin) continue;

    const mots = ligne.texte.split(" ");
    const sortie = Math.min(1, Math.max(0, (fin - local) / 8));
    const taille = width * 0.042;
    // Safe zones 9:16 : TikTok/Instagram recouvrent le bas (~15 %) et le
    // haut de l'écran — le texte remonte en vertical.
    const vertical = height > width;
    const ressortKicker = spring({
      frame: local - ligne.debut,
      fps,
      config: { damping: 13, stiffness: 240 },
    });

    return (
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          opacity: sortie,
        }}>
        {/* Kicker : étiquette de fonctionnalité en haut de l'écran */}
        {ligne.kicker ? (
          <div
            style={{
              position: "absolute",
              top: height * (vertical ? 0.075 : 0.055),
              left: 0,
              right: 0,
              display: "flex",
              justifyContent: "center",
              transform: `translateY(${(1 - ressortKicker) * -20}px)`,
              opacity: ressortKicker,
            }}>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: taille * 0.35,
                borderRadius: 999,
                backgroundColor: "#c0331b",
                color: "#fffdf6",
                padding: `${taille * 0.28}px ${taille * 0.65}px`,
                fontFamily: ARCHIVO,
                fontWeight: 700,
                fontSize: taille * 0.62,
                textTransform: "uppercase",
                letterSpacing: "0.14em",
                boxShadow: "0 6px 22px rgba(0,0,0,0.25)",
              }}>
              {ligne.kickerIcone ? (
                <Icone nom={ligne.kickerIcone} taille={taille * 0.75} couleur="#fffdf6" />
              ) : null}
              {ligne.kicker}
            </span>
          </div>
        ) : null}
        {/* Ligne éditoriale en bas */}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: height * (vertical ? 0.155 : 0.12),
            display: "flex",
            justifyContent: "center",
            transform: `translateY(${(1 - sortie) * 12}px)`,
          }}>
        <div
          style={{
            maxWidth: width * 0.86,
            textAlign: "center",
            fontFamily: FRAUNCES,
            fontWeight: 700,
            fontSize: taille,
            lineHeight: 1.3,
            color: ligne.sombre ? "#e9e6da" : "#1e3a2b",
            backgroundColor: ligne.sombre
              ? "rgba(13,18,15,0.6)"
              : "rgba(255,253,246,0.82)",
            borderRadius: taille * 0.5,
            padding: `${taille * 0.3}px ${taille * 0.75}px`,
            boxDecorationBreak: "clone",
          }}>
          {mots.map((mot, i) => {
            const ressort = spring({
              frame: local - ligne.debut - i * 2,
              fps,
              config: { damping: 15, stiffness: 175 },
            });
            if (ressort <= 0.001) return null;
            return (
              <span
                key={i}
                style={{
                  display: "inline-block",
                  whiteSpace: "pre",
                  opacity: ressort,
                  transform: `translateY(${(1 - ressort) * 12}px)`,
                }}>
                {mot}
                {i < mots.length - 1 ? " " : ""}
              </span>
            );
          })}
          </div>
        </div>
      </div>
    );
  }
  return null;
};
