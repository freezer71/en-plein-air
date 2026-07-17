import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { buildChecklist, computeProvisions, formatKgValue, type PackZone } from '@epa/core';
import { ChecklistView } from '@/components/checklist-view';
import { PackDiagram } from '@/components/pack-diagram';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import {
  loadLocalChecklist,
  saveLocalChecklist,
} from '@/features/trips/local-checklist';
import { t } from '@/lib/i18n';

/** Trip type pour le guide générique : 3 jours, 1 personne. */
const GUIDE_PARAMS = { days: 3, people: 1 };

/**
 * Guide du sac à dos hors trip : checklist type illustrée, coupe du sac et
 * provisions — accessible sans compte et sans réseau.
 */
export default function GuideSacScreen() {
  const sections = useMemo(() => buildChecklist(GUIDE_PARAMS), []);
  const provisions = useMemo(
    () => computeProvisions(GUIDE_PARAMS.days, GUIDE_PARAMS.people),
    [],
  );
  const [checkedIds, setCheckedIds] = useState<string[]>(loadLocalChecklist);
  const [zone, setZone] = useState<PackZone | null>(null);

  const toggle = (itemId: string) => {
    setCheckedIds((prev) => {
      const next = prev.includes(itemId)
        ? prev.filter((i) => i !== itemId)
        : [...prev, itemId];
      saveLocalChecklist(next);
      return next;
    });
  };

  const totalItems = sections.reduce((sum, s) => sum + s.items.length, 0);

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen
        options={{ title: t('checklist.genericTitle'), headerBackTitle: '' }}
      />
      <ScrollView contentContainerStyle={styles.content} testID="guide-sac">
        <ThemedText type="title">{t('checklist.genericTitle')}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {t('checklist.genericSubtitle')}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" testID="guide-progress">
          {t('checklist.progress', { done: checkedIds.length, total: totalItems })}
        </ThemedText>

        <View style={styles.block}>
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.blockTitle}>
            {t('checklist.packTitle')}
          </ThemedText>
          <PackDiagram selectedZone={zone} onZonePress={setZone} />
        </View>

        <ChecklistView
          sections={sections}
          checkedIds={checkedIds}
          onToggle={toggle}
          highlightZone={zone}
        />

        <View style={styles.block}>
          <ThemedText type="subtitle">{t('provisions.title')}</ThemedText>
          {provisions.lines.map((line) => (
            <View key={line.id} style={styles.provisionRow}>
              <ThemedText>{t(`provisions.lines.${line.id}`)}</ThemedText>
              <ThemedText themeColor="textSecondary">
                {t('provisions.line', { count: line.count, grams: line.gramsPerUnit })}
              </ThemedText>
            </View>
          ))}
          <ThemedText type="smallBold">
            {t('provisions.total', {
              kg: formatKgValue(provisions.totalGrams),
              people: GUIDE_PARAMS.people,
              days: GUIDE_PARAMS.days,
            })}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {t('provisions.water')}
          </ThemedText>
        </View>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: Spacing.four,
    gap: Spacing.four,
  },
  block: {
    gap: Spacing.two,
  },
  blockTitle: {
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  provisionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
});
