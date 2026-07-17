import { StyleSheet, View } from 'react-native';

import { Skeleton } from '@/components/ui/skeleton';
import { ThemedView } from '@/components/themed-view';
import { Radii, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Fantôme d'une `TrailRow` : même carte, trois lignes aux proportions du vrai
 * contenu (nom, stats, badge d'effort + distance). Affiché en pile pendant le
 * chargement initial des listes, à la place d'un spinner sec.
 */
export function TrailRowSkeleton() {
  const theme = useTheme();
  return (
    <ThemedView
      type="backgroundElement"
      style={[styles.card, { borderColor: theme.contour }]}>
      <Skeleton width="55%" height={18} radius={6} />
      <Skeleton width="82%" height={13} radius={6} />
      <View style={styles.footer}>
        <Skeleton width={68} height={20} radius={Radii.pill} />
        <Skeleton width={72} height={13} radius={6} />
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.one,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: 2,
  },
});
