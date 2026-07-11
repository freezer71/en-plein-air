import Svg, { Path } from 'react-native-svg';

import { CHECKLIST_ICONS, ICON_VIEWBOX, type ChecklistIconName } from '@epa/core';

/** Pictogramme de checklist — paths partagés web/mobile depuis @epa/core. */
export function ChecklistIcon({
  name,
  size = 28,
  color,
}: {
  name: ChecklistIconName;
  size?: number;
  color: string;
}) {
  const def = CHECKLIST_ICONS[name];
  return (
    <Svg width={size} height={size} viewBox={ICON_VIEWBOX}>
      {def.paths.map((p, i) => (
        <Path
          key={i}
          d={p.d}
          stroke={p.filled ? 'none' : color}
          strokeWidth={p.strokeWidth ?? 2}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill={p.filled ? color : 'none'}
        />
      ))}
    </Svg>
  );
}
