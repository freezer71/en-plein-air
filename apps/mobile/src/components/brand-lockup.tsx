import { Image } from 'expo-image';
import { openBrowserAsync } from 'expo-web-browser';
import { StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

const PUBLISHER_URL = 'https://koumalabs.org';

/** Côté d'une tuile en points ; rayon = 22 % du côté, comme le lockup du site. */
const TILE = 30;

/**
 * Lockup co-brandé du pied de l'écran Profil : tuile Kouma Labs ╱ icône
 * En Plein Air, l'équivalent mobile du footer du site. La tuile Kouma suit le
 * thème comme sur le web — variante CLAIRE (tuile blanche, pixels encre) en
 * thème clair, variante SOMBRE en thème sombre — et non l'inverse : elle doit
 * s'accorder au papier, pas trancher dessus, sans quoi elle jure à côté de la
 * tuile crème du produit. Cette dernière est fixe (c'est l'icône de l'app), et
 * la bordure `contour` commune empêche les deux de se fondre dans le papier.
 */
export function BrandLockup() {
  const theme = useTheme();
  const scheme = useColorScheme();

  return (
    <PressableScale
      haptic="selection"
      accessibilityRole="link"
      accessibilityLabel={t('app.publisher')}
      testID="brand-lockup"
      onPress={() => void openBrowserAsync(PUBLISHER_URL)}
      style={styles.lockup}>
      <Image
        source={
          scheme === 'dark'
            ? require('@/assets/lockup/kouma-mark.png')
            : require('@/assets/lockup/kouma-mark-light.png')
        }
        accessible={false}
        style={[styles.tile, { borderColor: theme.contour }]}
      />
      <ThemedText type="small" themeColor="textSecondary" style={styles.separator}>
        /
      </ThemedText>
      <Image
        source={require('@/assets/lockup/epa-mark.png')}
        accessible={false}
        style={[styles.tile, { borderColor: theme.contour }]}
      />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  lockup: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: Spacing.two,
    // Cible tactile confortable sans écarter les tuiles du reste du pied.
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  tile: {
    width: TILE,
    height: TILE,
    borderRadius: TILE * 0.22,
    borderWidth: StyleSheet.hairlineWidth,
  },
  separator: {
    opacity: 0.3,
  },
});
