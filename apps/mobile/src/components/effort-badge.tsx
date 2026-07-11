import { StyleSheet, Text, View } from 'react-native';

export const EFFORT_LEVELS: Record<number, { bg: string; label: string }> = {
  1: { bg: '#2e7d46', label: 'Facile' },
  2: { bg: '#6f7d1f', label: 'Modéré' },
  3: { bg: '#b26a00', label: 'Soutenu' },
  4: { bg: '#c24e12', label: 'Difficile' },
  5: { bg: '#b3261e', label: 'Très difficile' },
};
const LEVELS = EFFORT_LEVELS;

/** Cotation d'effort 1-5 : couleur + libellé + niveau (jamais couleur seule). */
export function EffortBadge({ level }: { level: number }) {
  const spec = LEVELS[level] ?? LEVELS[3];
  return (
    <View style={[styles.badge, { backgroundColor: spec.bg }]}>
      <Text style={styles.label}>
        {spec.label} · {level}/5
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
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
  },
});
