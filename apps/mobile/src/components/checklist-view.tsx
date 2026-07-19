import { StyleSheet, View } from 'react-native';

import type { ChecklistSection, PackZone } from '@epa/core';
import { ChecklistIcon } from '@/components/checklist-icon';
import { ThemedText } from '@/components/themed-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { ON_INK, Radii, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

/**
 * Checklist illustrée par sections : pictogramme, libellé, quantité, zone de
 * rangement et case à cocher. `highlightZone` (venant de la coupe du sac)
 * estompe les items des autres zones.
 */
export function ChecklistView({
  sections,
  checkedIds,
  onToggle,
  highlightZone,
}: {
  sections: ChecklistSection[];
  checkedIds: string[];
  onToggle: (itemId: string) => void;
  highlightZone?: PackZone | null;
}) {
  const theme = useTheme();
  const checked = new Set(checkedIds);

  return (
    <View style={styles.container}>
      {sections.map((section) => (
        <View key={section.id} style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionTitle}>
            {t(`checklist.sections.${section.id}`)}
          </ThemedText>
          {section.items.map((item) => {
            const isChecked = checked.has(item.id);
            const dimmed = highlightZone != null && item.zone !== highlightZone;
            return (
              <PressableScale
                key={item.id}
                onPress={() => onToggle(item.id)}
                haptic="selection"
                testID={`checklist-item-${item.id}`}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: isChecked }}
                accessibilityLabel={t(`checklist.items.${item.id}`)}
                hitSlop={{ top: 4, bottom: 4 }}>
                <View style={[styles.row, dimmed && styles.dimmed]}>
                  <ChecklistIcon
                    name={item.icon}
                    size={30}
                    color={isChecked ? theme.textSecondary : theme.text}
                  />
                  <View style={styles.labelBlock}>
                    <ThemedText
                      themeColor={isChecked ? 'textSecondary' : 'text'}
                      style={isChecked && styles.struck}>
                      {t(`checklist.items.${item.id}`)}
                      {item.qty != null &&
                        `  ${t(`checklist.qty.${item.qtyUnit ?? 'u'}`, { count: item.qty })}`}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {t(`checklist.zones.${item.zone}`)}
                      {item.reasonKey ? ` · ${t(item.reasonKey)}` : ''}
                    </ThemedText>
                  </View>
                  <View
                    style={[
                      styles.checkbox,
                      { borderColor: isChecked ? theme.blaze : theme.contour },
                      isChecked && { backgroundColor: theme.blaze },
                    ]}>
                    {isChecked && <ThemedText style={styles.checkmark}>✓</ThemedText>}
                  </View>
                </View>
              </PressableScale>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.three,
  },
  section: {
    gap: Spacing.one,
  },
  sectionTitle: {
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.one,
  },
  dimmed: {
    opacity: 0.3,
  },
  labelBlock: {
    flex: 1,
    gap: 1,
  },
  struck: {
    textDecorationLine: 'line-through',
  },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: Radii.card,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkmark: {
    // Coche sur case remplie blaze → ON_INK.
    color: ON_INK,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 18,
  },
});
