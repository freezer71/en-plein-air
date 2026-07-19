import { StyleSheet, Text, View } from 'react-native';

import { ON_INK } from '@/constants/theme';
import { t } from '@/lib/i18n';

// Couleur seule ici ; le libellé de cotation vient de `trails.effortLabels`
// (i18n) pour rester la source unique — même index que la liste des filtres.
// fixe : échelle d'effort (couleurs identiques en clair et sombre).
export const EFFORT_LEVELS: Record<number, { bg: string }> = {
  1: { bg: '#2e7d46' },
  2: { bg: '#6f7d1f' },
  3: { bg: '#b26a00' },
  4: { bg: '#c24e12' },
  5: { bg: '#b3261e' },
};
const LEVELS = EFFORT_LEVELS;

/** Cotation d'effort 1-5 : couleur + libellé + niveau (jamais couleur seule). */
export function EffortBadge({ level }: { level: number }) {
  const spec = LEVELS[level] ?? LEVELS[3];
  const safeLevel = LEVELS[level] ? level : 3;
  return (
    <View style={[styles.badge, { backgroundColor: spec.bg }]}>
      <Text style={styles.label}>
        {t(`trails.effortLabels.${safeLevel - 1}`)} · {level}/5
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
    alignSelf: 'flex-start',
  },
  label: {
    // Texte sur badge d'effort plein → ON_INK.
    color: ON_INK,
    fontSize: 12,
    fontWeight: '600',
  },
});
