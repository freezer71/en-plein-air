import { AbsoluteFill } from "remotion";
import type { Station } from "../durees";
import { FRAUNCES } from "../fontes";
import type { Format } from "../format";
import { PapierVivant } from "../fond/PapierVivant";
import { CLAIR } from "../theme";
import { StationAppel } from "./StationAppel";
import { StationBivouac } from "./StationBivouac";
import { StationCta } from "./StationCta";
import { StationGuider } from "./StationGuider";
import { StationOrage } from "./StationOrage";
import { StationPreparer } from "./StationPreparer";

export type StationScene = React.FC<{
  station: Station;
  stations: readonly Station[];
  format: Format;
}>;

/** Aplat de travail pour les stations pas encore écrites. */
export const StationPlaceholder: StationScene = ({ station }) => (
  <AbsoluteFill>
    <PapierVivant />
    <AbsoluteFill
      style={{
        alignItems: "center",
        justifyContent: "center",
        fontFamily: FRAUNCES,
        fontSize: 64,
        color: CLAIR.ink,
      }}>
      {station.id}
    </AbsoluteFill>
  </AbsoluteFill>
);

export const SCENES: Record<string, StationScene> = {
  appel: StationAppel,
  preparer: StationPreparer,
  guider: StationGuider,
  orage: StationOrage,
  bivouac: StationBivouac,
  cta: StationCta,
};
