import type { Chapitre } from "../durees";
import type { Format } from "../format";

export interface SceneProps {
  chapitre: Chapitre;
  format: Format;
}

export type Scene = React.FC<SceneProps>;
