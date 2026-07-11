import { View, StyleSheet } from 'react-native';
import Svg, { Path, Text as SvgText } from 'react-native-svg';

import { PACK_DIAGRAM, type PackZone } from '@epa/core';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

const [, , VIEW_W, VIEW_H] = PACK_DIAGRAM.viewBox.split(' ').map(Number);

/**
 * Coupe illustrée du sac à dos : zones de rangement touchables. La zone
 * sélectionnée est surlignée et filtre la checklist associée.
 */
export function PackDiagram({
  selectedZone,
  onZonePress,
}: {
  selectedZone: PackZone | null;
  onZonePress: (zone: PackZone | null) => void;
}) {
  const theme = useTheme();

  return (
    <View>
      <View style={styles.frame}>
        <Svg width="100%" height="100%" viewBox={PACK_DIAGRAM.viewBox}>
          {PACK_DIAGRAM.zones.map((z) => {
            const selected = selectedZone === z.zone;
            return (
              <Path
                key={z.zone}
                d={z.path}
                fill={selected ? 'rgba(192, 51, 27, 0.22)' : 'rgba(30, 58, 43, 0.08)'}
                stroke={selected ? theme.blaze : theme.contour}
                strokeWidth={selected ? 2 : 1}
                onPress={() => onZonePress(selected ? null : z.zone)}
                testID={`pack-zone-${z.zone}`}
              />
            );
          })}
          <Path
            d={PACK_DIAGRAM.outlinePath}
            fill="none"
            stroke={theme.text}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {PACK_DIAGRAM.zones.map((z) => (
            <SvgText
              key={`label-${z.zone}`}
              x={z.label.x}
              y={z.label.y}
              fontSize={11}
              fontWeight={selectedZone === z.zone ? '700' : '400'}
              fill={selectedZone === z.zone ? theme.blaze : theme.textSecondary}
              textAnchor="middle">
              {shortLabel(z.zone)}
            </SvgText>
          ))}
        </Svg>
      </View>
      <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
        {selectedZone
          ? t(`checklist.zones.${selectedZone}`)
          : t('checklist.packHint')}
      </ThemedText>
    </View>
  );
}

/** Étiquette courte dans le dessin — le libellé complet vit sous le schéma. */
function shortLabel(zone: PackZone): string {
  const short: Record<PackZone, string> = {
    fond: 'Fond',
    dos: 'Dos',
    milieu: 'Milieu',
    haut: 'Dessus',
    rabat: 'Rabat',
    poches: 'Poche',
    exterieur: 'Extérieur',
  };
  return short[zone];
}

const styles = StyleSheet.create({
  frame: {
    alignSelf: 'center',
    width: '70%',
    maxWidth: 280,
    aspectRatio: (VIEW_W ?? 240) / (VIEW_H ?? 320),
  },
  hint: {
    textAlign: 'center',
    marginTop: Spacing.one,
  },
});
