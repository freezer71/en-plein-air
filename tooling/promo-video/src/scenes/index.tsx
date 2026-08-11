import { AbsoluteFill } from "remotion";
import { SceneCarton } from "../cartons/InterTitre";
import { ARCHIVO, FRAUNCES } from "../fontes";
import { CLAIR, SOMBRE } from "../theme";
import { VO } from "../vo";
import { SCRIPT_VO } from "../vo-script";
import type { Scene } from "./types";

export type { Scene, SceneProps } from "./types";

/**
 * Aplat de travail : ambiance du chapitre + repères (titre, VO) pour
 * l'animatique. Chaque scène réelle remplace son entrée dans SCENES.
 */
export const ScenePlaceholder: Scene = ({ chapitre }) => {
  const sombre = chapitre.mode === "encre";
  const palette = sombre ? SOMBRE : CLAIR;
  const ligne = SCRIPT_VO.find((l) => l.slug === chapitre.vo);
  const clip = chapitre.vo ? VO[chapitre.vo] : undefined;
  return (
    <AbsoluteFill
      style={{
        backgroundColor: palette.paper,
        color: palette.ink,
        alignItems: "center",
        justifyContent: "center",
        padding: 80,
        gap: 28,
      }}>
      <div style={{ fontFamily: FRAUNCES, fontSize: 64, fontWeight: 700 }}>
        {chapitre.id}
      </div>
      {chapitre.titre ? (
        <div
          style={{
            fontFamily: FRAUNCES,
            fontSize: 44,
            fontWeight: 600,
            color: palette.blaze,
            textAlign: "center",
          }}>
          {chapitre.titre}
        </div>
      ) : null}
      {ligne && clip ? (
        <div
          style={{
            fontFamily: ARCHIVO,
            fontSize: 30,
            color: palette.inkSoft,
            textAlign: "center",
            maxWidth: 760,
          }}>
          VO {ligne.registre} ({clip.durS.toFixed(1)} s) — « {ligne.texte} »
        </div>
      ) : null}
      <div style={{ fontFamily: ARCHIVO, fontSize: 24, color: palette.inkFaint }}>
        {chapitre.duree} frames · mode {chapitre.mode}
      </div>
    </AbsoluteFill>
  );
};

/**
 * Registre des scènes du montage — les chapitres absents tombent sur le
 * placeholder d'animatique.
 */
import { N2Crepuscule } from "./N2Crepuscule";
import { S1Aube } from "./S1Aube";
import { S3Guidage } from "./S3Guidage";
import { S4HorsLigne } from "./S4HorsLigne";
import { S5Meteo } from "./S5Meteo";
import { S6Bivouac } from "./S6Bivouac";
import { S7Bonus } from "./S7Bonus";
import { S8Cta } from "./S8Cta";
import { S9Payoff } from "./S9Payoff";

export const SCENES: Record<string, Scene> = {
  aube: S1Aube,
  int1: SceneCarton,
  guidage: S3Guidage,
  int2: SceneCarton,
  horsligne: S4HorsLigne,
  int3: SceneCarton,
  meteo: S5Meteo,
  crepuscule: N2Crepuscule,
  bivouac: S6Bivouac,
  bonus: S7Bonus,
  int4: SceneCarton,
  payoff: S9Payoff,
  cta: S8Cta,
};
