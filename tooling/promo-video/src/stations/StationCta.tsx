import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { reperes } from "../durees";
import { PapierVivant } from "../fond/PapierVivant";
import { ARCHIVO, FRAUNCES } from "../fontes";
import { Ecran } from "../telephone/Ecran";
import { Telephone } from "../telephone/Telephone";
import { ajoute, derive, melange, type Pose } from "../telephone/poses";
import { CLAIR } from "../theme";
import type { StationScene } from "./index";

const MENTIONS =
  "Météo-France AROME & ARPEGE · OpenStreetMap · Plan IGN Géoplateforme · " +
  "Norme DIN 33466 / Vallée de Chamonix — zone pilote · " +
  "Bivouac : réglementation locale à vérifier sur place.";

/** Final : le téléphone se redresse face caméra, badge qui CLAQUE + onde. */
export const StationCta: StationScene = ({ station, stations, format }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const r = reperes(stations);
  const badge = r.ctaBadge - station.debut;
  const action = r.ctaAction - station.debut;
  const vertical = height > width;
  // Poses en px : `y` fixe convient au 9:16 (référence validée, NE PAS
  // CHANGER), mais en 16:9 `height` est bien plus petite (1080 vs 1920) —
  // un offset fixe ne remonte plus assez le téléphone pour dégager le bloc
  // texte. En 16:9 on dérive donc `y` de `height`, au même ratio ARRIVEE/FACE
  // (0,75) que les valeurs 9:16 d'origine (-60/-80).
  const ARRIVEE: Pose = { x: 0, y: vertical ? -60 : -height * 0.12, echelle: 0.88, rotX: 4, rotY: -14, rotZ: 2 };
  const FACE: Pose = { x: 0, y: vertical ? -80 : -height * 0.16, echelle: 0.8, rotX: 0, rotY: 0, rotZ: 0 };

  const t = interpolate(frame, [0, 26], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const claque = spring({ frame: frame - badge, fps, config: { damping: 15, stiffness: 150 } });
  const onde = interpolate(frame, [badge, badge + 22], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const montreAction = interpolate(frame, [action, action + 10], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const mentions = interpolate(frame, [action + 8, action + 26], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  // Taille de typo dérivée de la LARGEUR ÉQUIVALENTE 9:16 (`base`), jamais
  // de la largeur réelle du cadre : en 16:9, `width` (1920) est ~1,8× la
  // largeur d'un cadre 9:16 de même hauteur, ce qui faisait exploser le
  // bloc texte (96 px sur 1080 de haut) jusqu'à chevaucher le téléphone.
  // `base` ramène le calcul à la largeur qu'aurait un cadre 9:16 de la
  // même hauteur : le mot-symbole rend à la même taille dans les deux
  // formats.
  const base = vertical ? width : (height * 9) / 16;
  const tailleMot = base * 0.09;

  return (
    <>
      <PapierVivant />
      <Telephone
        pose={ajoute(melange(ARRIVEE, FACE, t), derive(frame, 0.6))}
        largeur={width * (vertical ? 0.34 : 0.13)}>
        <Ecran src="captures/cta.mp4" depuisSeconde={0.5} />
      </Telephone>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: height * (vertical ? 0.17 : 0.09), textAlign: "center", pointerEvents: "none" }}>
        <div style={{ fontFamily: FRAUNCES, fontWeight: 900, fontSize: tailleMot, color: CLAIR.ink }}>
          En Plein Air
        </div>
        {/* Badge : claque + onde blaze */}
        <div style={{ position: "relative", display: "inline-block", marginTop: tailleMot * 0.35, transform: `scale(${0.6 + 0.4 * claque})`, opacity: claque }}>
          {onde > 0 && onde < 1 ? (
            <div
              style={{
                position: "absolute",
                inset: -tailleMot * 0.3,
                borderRadius: 999,
                border: `3px solid ${CLAIR.blaze}`,
                transform: `scale(${0.7 + onde})`,
                opacity: 0.6 * (1 - onde),
              }}
            />
          ) : null}
          <span
            style={{
              display: "inline-block",
              borderRadius: 999,
              backgroundColor: CLAIR.blaze,
              color: "#fffdf6",
              fontFamily: ARCHIVO,
              fontWeight: 700,
              fontSize: tailleMot * 0.42,
              padding: `${tailleMot * 0.22}px ${tailleMot * 0.55}px`,
            }}>
            Gratuite sur iOS — bientôt sur Android
          </span>
        </div>
        <div style={{ marginTop: tailleMot * 0.4, fontFamily: ARCHIVO, fontWeight: 600, fontSize: tailleMot * 0.38, color: CLAIR.inkSoft, opacity: montreAction }}>
          Téléchargez-la avant votre prochaine rando.
        </div>
        <div style={{ margin: `${tailleMot * 0.5}px auto 0`, maxWidth: width * 0.86, fontFamily: ARCHIVO, fontSize: tailleMot * 0.2, lineHeight: 1.5, color: CLAIR.inkFaint, opacity: mentions }}>
          {MENTIONS}
        </div>
      </div>
    </>
  );
};
