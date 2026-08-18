/**
 * V15 « La nuit gagnée » — montage du scénario validé : 11 plans IA
 * (duo consistant, Kling 3.0) + station CTA V13 réutilisée. Composition
 * autonome (comme ExtraitV14) : elle n'importe de la V13 que ce qu'elle
 * réutilise vraiment (PlanCta, PapierVivant, thème, durées).
 * Fenêtres de lecture des masters 5 s choisies sur les gestes contrôlés
 * au gate 2 ; inserts POV = vraies captures de l'app.
 */

import {
  AbsoluteFill,
  Audio,
  Easing,
  interpolate,
  OffthreadVideo,
  Sequence,
  staticFile,
  useCurrentFrame,
} from "remotion";
import { FPS, PLANS_V15, POV_V15, plan as cherchePlan } from "./durees";
import { DIMENSIONS, type Format } from "./format";
import { ARCHIVO, FRAUNCES } from "./fontes";
import { PapierVivant } from "./fond/PapierVivant";
import { PlanCta } from "./plans/PlanCta";
import { CLAIR } from "./theme";

/** Fenêtre de lecture de chaque master 5 s (geste utile au bon moment). */
const DEPUIS_S: Record<string, number> = {
  aube: 1.5,
  foretMatin: 1.0,
  planNuit: 2.5,
  revelation: 2.0,
  crete: 1.0,
  cielTourne: 2.3,
  meteo: 2.8,
  decision: 1.5,
  descente: 1.5,
  nuit: 0.8,
  reveil: 1.3,
};

/** Inserts POV (UI réelle plein cadre) des deux consultations. */
const POV: Record<string, { src: string; depuisS: number; cadrageTop: number }> = {
  planNuit: { src: "captures/prep-carte.mp4", depuisS: 0.5, cadrageTop: -180 },
  meteo: { src: "captures/orage.mp4", depuisS: 1.7, cadrageTop: -320 },
};

/** Lignes éditoriales (Fraunces, sans voix) : id du plan → texte. */
const LIGNES: Record<string, string> = {
  aube: "Samedi, 6 h 40.",
  foretMatin: "L'envie : dormir là-haut.",
  cielTourne: "Le ciel tourne.",
  decision: "Ce soir, on dort plus bas.",
  nuit: "L'orage est passé là-haut.",
  reveil: "Pas ici.",
};

const CAVEAT_BIVOUAC =
  "Bivouac : réglementation locale dans l'app — vérifiez les arrêtés.";

/** Master 5 s posé plein cadre, en cover. */
const Rush: React.FC<{ id: string }> = ({ id }) => (
  <OffthreadVideo
    src={staticFile(`reel-v15/plan-${chercheNumero(id)}.mp4`)}
    muted
    startFrom={Math.round((DEPUIS_S[id] ?? 0) * FPS)}
    style={{ width: "100%", height: "100%", objectFit: "cover" }}
  />
);

/** Numéro de fichier du master (ordre du scénario, CTA exclu). */
function chercheNumero(id: string): string {
  const ordre = [
    "aube",
    "foretMatin",
    "planNuit",
    "revelation",
    "crete",
    "cielTourne",
    "meteo",
    "decision",
    "descente",
    "nuit",
    "reveil",
  ];
  return String(ordre.indexOf(id) + 1).padStart(2, "0");
}

/** Insert POV : la vraie capture (1080×2348) recadrée sur le bloc utile. */
const InsertPov: React.FC<{ id: string }> = ({ id }) => {
  const frame = useCurrentFrame();
  const pov = POV[id];
  if (!pov) return null;
  const echelle = interpolate(frame, [0, 45], [1.0, 1.04], {
    easing: Easing.inOut(Easing.ease),
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill style={{ backgroundColor: CLAIR.paper, overflow: "hidden" }}>
      <OffthreadVideo
        src={staticFile(pov.src)}
        muted
        startFrom={Math.round(pov.depuisS * FPS)}
        style={{
          position: "absolute",
          top: pov.cadrageTop,
          left: 0,
          width: 1080,
          transform: `scale(${echelle})`,
        }}
      />
    </AbsoluteFill>
  );
};

/** Ligne éditoriale sur l'image : scrim doux en tête de cadre + Fraunces. */
const Ligne: React.FC<{ texte: string; duree: number }> = ({ texte, duree }) => {
  const frame = useCurrentFrame();
  const opacite = interpolate(frame, [4, 20, duree - 10, duree], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const montee = interpolate(frame, [4, 20], [12, 0], {
    easing: Easing.out(Easing.ease),
    extrapolateRight: "clamp",
  });
  return (
    <>
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 420,
          background:
            "linear-gradient(180deg, rgba(12,16,12,0.42), rgba(12,16,12,0))",
          opacity: opacite,
        }}
      />
      <div
        style={{
          position: "absolute",
          top: 168,
          left: 86,
          width: 1080 - 172,
          textAlign: "center",
          fontFamily: FRAUNCES,
          fontWeight: 600,
          fontSize: 64,
          lineHeight: 1.15,
          color: "#fffdf6",
          opacity: opacite,
          transform: `translateY(${montee}px)`,
        }}
      >
        {texte}
      </div>
    </>
  );
};

/** Caveat réglementaire du plan nuit, hors safe zones 9:16. */
const Caveat: React.FC<{ duree: number }> = ({ duree }) => {
  const frame = useCurrentFrame();
  const opacite = interpolate(frame, [10, 26, duree - 8, duree], [0, 0.78, 0.78, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <div
      style={{
        position: "absolute",
        bottom: 1920 * 0.155,
        left: 90,
        width: 1080 - 180,
        textAlign: "center",
        fontFamily: ARCHIVO,
        fontSize: 26,
        color: "#fffdf6",
        opacity: opacite,
      }}
    >
      {CAVEAT_BIVOUAC}
    </div>
  );
};

/**
 * Wordmark d'ouverture : kicker petites capitales POSÉ AU-DESSUS de la
 * ligne éditoriale (lockup, jamais en collision) — la vignette du feed
 * est brandée dès la frame 0.
 */
const WordmarkOuverture: React.FC = () => {
  const frame = useCurrentFrame();
  const opacite = interpolate(frame, [150, 175], [0.9, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <div
      style={{
        position: "absolute",
        top: 112,
        left: 0,
        right: 0,
        textAlign: "center",
        fontFamily: ARCHIVO,
        fontWeight: 600,
        fontSize: 24,
        letterSpacing: "0.22em",
        textTransform: "uppercase",
        color: "#fffdf6",
        opacity: opacite,
      }}
    >
      En Plein Air
    </div>
  );
};

/** Le montage 9:16 (sans audio : l'habillage 16:9 le réutilise tel quel). */
const Montage: React.FC<{ format: Format }> = ({ format }) => (
  <>
    {PLANS_V15.filter((p) => p.id !== "cta").map((p) => {
      const pov = POV[p.id];
      const ligne = LIGNES[p.id];
      return (
        <Sequence key={p.id} from={p.debut} durationInFrames={p.duree} name={p.id}>
          {pov ? (
            <>
              <Sequence durationInFrames={POV_V15}>
                <Rush id={p.id} />
              </Sequence>
              <Sequence from={POV_V15} durationInFrames={p.duree - POV_V15}>
                <InsertPov id={p.id} />
              </Sequence>
            </>
          ) : (
            <Rush id={p.id} />
          )}
          {ligne ? <Ligne texte={ligne} duree={p.duree} /> : null}
          {p.id === "nuit" ? <Caveat duree={p.duree} /> : null}
        </Sequence>
      );
    })}
    <WordmarkOuverture />
  </>
);

export const PromoV15: React.FC<{ format: Format }> = ({ format }) => {
  const cta = cherchePlan(PLANS_V15, "cta");
  if (!cta) throw new Error("Montage V15 sans CTA");
  const sequenceCta = (
    <Sequence from={cta.debut} durationInFrames={cta.duree} name="cta">
      <PlanCta plan={cta} plans={PLANS_V15} format={format} />
    </Sequence>
  );

  if (format === "16x9") {
    const master = DIMENSIONS["9x16"];
    const cadre = DIMENSIONS["16x9"];
    const echelle = cadre.hauteur / master.hauteur;
    const largeurVolet = master.largeur * echelle;
    return (
      <AbsoluteFill style={{ backgroundColor: CLAIR.paper }}>
        <PapierVivant />
        <div
          style={{
            position: "absolute",
            top: 0,
            left: (cadre.largeur - largeurVolet) / 2,
            width: largeurVolet,
            height: cadre.hauteur,
            overflow: "hidden",
            boxShadow: `0 0 0 2px ${CLAIR.contour}, 0 18px 60px rgba(30,58,43,0.18)`,
          }}
        >
          <div
            style={{
              width: master.largeur,
              height: master.hauteur,
              transform: `scale(${echelle})`,
              transformOrigin: "top left",
            }}
          >
            <Montage format={format} />
          </div>
        </div>
        {sequenceCta}
        <Audio src={staticFile("audio/mix-v15.m4a")} />
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{ backgroundColor: CLAIR.paper }}>
      <Montage format={format} />
      {sequenceCta}
      <Audio src={staticFile("audio/mix-v15.m4a")} />
    </AbsoluteFill>
  );
};
