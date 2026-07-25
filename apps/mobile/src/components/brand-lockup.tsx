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
 * En Plein Air, l'équivalent mobile du footer du site. La tuile Kouma bascule
 * (pixels clairs sur fond sombre en thème clair, et inversement) exactement
 * comme la paire de SVG du web ; l'icône produit garde son fond crème dans les
 * deux thèmes — la bordure `contour` commune l'empêche de se fondre dans le
 * papier en thème clair.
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
            ? require('@/assets/lockup/kouma-mark-light.png')
            : require('@/assets/lockup/kouma-mark.png')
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
