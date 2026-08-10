import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { Camera } from "../camera/Camera";
import { DuoDecor } from "../personnage/DuoDecor";
import { COQUE } from "../theme";
import {
  EcranGuidage,
  progressionAvecPauses,
  puckA,
  VIEW_H,
  VIEW_W,
} from "../ui/PhoneGuidage";
import type { Scene } from "./types";

/**
 * CH3 — le guidage plein cadre. L'écran de l'app est agrandi (échelle 6 :
 * canvas ~1680×3636), la caméra SUIT le puck le long du tracé avec les
 * pauses-marqueurs, dézoome sur le chip d'alerte hors-tracé (bonus) puis
 * sur la vue complète. Coupe franche en sortie vers l'inter-titre.
 */
const ECHELLE = 6;

export const S3Guidage: Scene = ({ chapitre, format }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const duree = chapitre.duree;

  // Fenêtres du chapitre : dessin du tracé, marche du puck, alerte, finale.
  const traceDessinee = interpolate(frame, [0, 26], [0, 1], {
    extrapolateRight: "clamp",
  });
  // Le puck parcourt le tracé sur le gros du chapitre.
  const tPuck = interpolate(frame, [18, duree - 34], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const progress = progressionAvecPauses(tPuck);
  // La caméra suit le puck (coordonnées monde = écran × échelle).
  const p = puckA(progress);
  const zoomSuivi = format === "9x16" ? 0.85 : 0.66;
  // Assez zoomé pour que l'écran (280×6 = 1680 monde) couvre le cadre.
  const zoomLarge = format === "9x16" ? 0.66 : 0.31;

  // Trois régimes : suivi serré → recul sur l'alerte → vue complète.
  const t1 = duree - 56;
  const t2 = duree - 30;
  // L'alerte bonus n'apparaît qu'en vue large (sinon elle serait géante).
  const alerte = interpolate(frame, [t2, t2 + 8, duree - 12, duree - 5], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const zoom = Math.exp(
    interpolate(
      frame,
      [0, t1, t2, duree],
      [Math.log(zoomSuivi * 0.92), Math.log(zoomSuivi), Math.log(zoomLarge * 1.25), Math.log(zoomLarge)],
      { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
    ),
  );
  const cx = interpolate(frame, [0, t1, t2, duree], [p.x, p.x, VIEW_W / 2, VIEW_W / 2], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const cy = interpolate(frame, [0, t1, t2, duree], [p.y, p.y, VIEW_H / 2, VIEW_H / 2], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ backgroundColor: COQUE }}>
      <Camera etapes={[{ frame: 0, x: cx * ECHELLE, y: cy * ECHELLE, zoom }]}>
        <EcranGuidage
          progress={progress}
          traceDessinee={traceDessinee}
          alerte={alerte}
          echelle={ECHELLE}
        />
      </Camera>
      {/* Décor : le duo SUIT le guidage en marchant… et quand l'alerte
          hors-tracé se déclenche (t2), il s'arrête net et vérifie le
          téléphone — l'histoire de l'écran, jouée en bas de cadre. */}
      <div
        style={{
          position: "absolute",
          bottom: -height * 0.004,
          left: interpolate(frame, [0, t2], [width * 0.05, width * 0.52], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          opacity: interpolate(frame, [14, 28], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          transform: `scaleX(${interpolate(frame, [t2 - 4, t2, t2 + 4], [1, 0.12, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })})`,
          transformOrigin: "50% 100%",
        }}>
        <DuoDecor action={frame < t2 ? "marche" : "consulte"} hauteur={height * 0.082} opacite={0.5} />
      </div>
    </AbsoluteFill>
  );
};
