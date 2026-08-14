import { Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { MICRO_COUPES } from "../durees";
import { PapierVivant } from "../fond/PapierVivant";
import { Ecran } from "../telephone/Ecran";
import { Telephone } from "../telephone/Telephone";
import { ajoute, derive, type Pose } from "../telephone/poses";
import type { StationScene } from "./index";

/**
 * Le montage éclair : 4 micro-coupes de 45 frames calées sur le beat —
 * carte → filtres → checklist → hors-ligne. À chaque micro-coupe le
 * téléphone CHANGE franchement d'angle (coupe franche, pas de morphing).
 */
const PLANS: readonly { src: string; pose: Pose; depuisSeconde: number }[] = [
  { src: "captures/prep-carte.mp4", pose: { x: -30, y: 10, echelle: 1, rotX: 2, rotY: 14, rotZ: -2 }, depuisSeconde: 0.3 },
  { src: "captures/prep-filtres.mp4", pose: { x: 40, y: -12, echelle: 1.04, rotX: 5, rotY: -16, rotZ: 2.5 }, depuisSeconde: 0.3 },
  { src: "captures/prep-checklist.mp4", pose: { x: -20, y: 0, echelle: 1.02, rotX: -3, rotY: 10, rotZ: -3 }, depuisSeconde: 0.3 },
  // Vérifié empiriquement (revue finale C1) : à cause de l'interaction entre
  // notre <Sequence> par micro-plan et le <Sequence from={-startFrom}> que
  // <OffthreadVideo> génère en interne pour `startFrom`/`trimBefore`, la
  // fenêtre réellement lue par ce clip pour depuisSeconde=0.3 reste bloquée
  // sur son état « 0 % » (aucune traversée des paliers 15 %/30 % visibles
  // avant 44 %). depuisSeconde=1.0 fait lire la fenêtre 0 %→15 %→30 % du
  // clip (conforme à captures/README.md) — vérifié par rendu complet, pas
  // seulement par still. Ne pas revenir à 0.3 sans re-vérifier à l'image.
  { src: "captures/prep-horsligne.mp4", pose: { x: 25, y: 8, echelle: 1.06, rotX: 4, rotY: -12, rotZ: 1.5 }, depuisSeconde: 1.0 },
];

export const StationPreparer: StationScene = ({ format }) => {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();
  // Index du micro-plan courant (45 f chacun, dernier tient jusqu'à la fin).
  const index = Math.min(
    PLANS.length - 1,
    MICRO_COUPES.filter((c) => frame >= c).length - 1,
  );
  const plan = PLANS[index];
  if (!plan) return null;
  const local = frame - (MICRO_COUPES[index] ?? 0);
  return (
    <>
      <PapierVivant />
      {/* Chaque micro-plan dans SA propre Sequence : `<OffthreadVideo>` lit
       * sa position depuis la Sequence englobante, pas depuis `local`. Sans
       * ça, les plans 3 et 4 hériteraient de la frame de la station entière
       * (90-134/135-179) et épuiseraient leur clip avant la fin du plan
       * (gel de 1,5 s, cf. revue finale C1). */}
      <Sequence from={MICRO_COUPES[index]} durationInFrames={45} name={`micro-${index}`}>
        <Telephone
          pose={ajoute(plan.pose, derive(local + index * 100, 1))}
          largeur={width * (format === "9x16" ? 0.54 : 0.17)}>
          <Ecran src={plan.src} depuisSeconde={plan.depuisSeconde} />
        </Telephone>
      </Sequence>
    </>
  );
};
