import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { PLANS, type Plan } from "./durees";
import { DIMENSIONS, type Format } from "./format";
import { CLAIR } from "./theme";
import { PapierVivant } from "./fond/PapierVivant";
import { SCENES, PlanPlaceholder } from "./plans";
import { Wordmark, Legendes } from "./cartons/Legende";

/**
 * Le montage : chaque plan est une <Sequence> en coupe franche. 9:16 : les
 * scènes remplissent le cadre. 16:9 : HABILLAGE du master vertical (spec)
 * — le montage 9:16 est rendu dans un volet centré à l'échelle 0,5625 sur
 * le fond papier ; seul le CTA (déjà nativement 16:9) se rend plein cadre.
 * Wordmark et légendes restent à l'échelle de la composition dans les
 * deux formats.
 */
export const PromoVideo: React.FC<{
  format: Format;
  plans?: readonly Plan[];
  /** Piste masterisée correspondant au montage (scripts/mixage.mjs). */
  audioSrc?: string;
}> = ({ format, plans = PLANS, audioSrc = "audio/mix.m4a" }) => {
  const sequences = (filtre: (p: Plan) => boolean) =>
    plans.filter(filtre).map((p) => {
      const Scene = SCENES[p.id] ?? PlanPlaceholder;
      return (
        <Sequence key={p.id} from={p.debut} durationInFrames={p.duree} name={p.id}>
          <Scene plan={p} plans={plans} format={format} />
        </Sequence>
      );
    });

  if (format === "16x9") {
    const master = DIMENSIONS["9x16"];
    const cadre = DIMENSIONS["16x9"];
    const echelle = cadre.hauteur / master.hauteur; // 0,5625
    const largeurVolet = master.largeur * echelle; // 607,5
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
          }}>
          <div
            style={{
              width: master.largeur,
              height: master.hauteur,
              transform: `scale(${echelle})`,
              transformOrigin: "top left",
            }}>
            {sequences((p) => p.id !== "cta")}
          </div>
        </div>
        {sequences((p) => p.id === "cta")}
        <Wordmark plans={plans} />
        <Legendes plans={plans} />
        <Audio src={staticFile(audioSrc)} />
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{ backgroundColor: CLAIR.paper }}>
      {sequences(() => true)}
      <Wordmark plans={plans} />
      <Legendes plans={plans} />
      <Audio src={staticFile(audioSrc)} />
    </AbsoluteFill>
  );
};
