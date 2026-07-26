import { type ReactElement } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { Fonts } from '@/constants/theme';
import { t } from '@/lib/i18n';

/**
 * Rideau d'économie d'écran, à poser au-dessus de tout l'écran de guidage.
 *
 * Pendant une sortie, le keep-awake maintient l'écran allumé en continu : c'est
 * le premier consommateur de batterie de la journée. Le rideau est un aplat noir
 * plein écran — sur une dalle OLED, un pixel noir n'est pas allumé, la
 * consommation d'affichage tombe donc quasiment à zéro.
 *
 * Tant que le chrono tourne, le keep-awake de l'écran de sortie est actif : le
 * téléphone ne se verrouille pas, il s'éteint seulement visuellement, et le
 * GPS, le chrono et les alertes continuent de tourner derrière le voile. Un tap
 * n'importe où réveille l'écran.
 *
 * Le voile ne crée PAS ce keep-awake et ne peut pas le garantir : à la pause,
 * l'écran de sortie le relâche et l'OS reprend son verrouillage automatique.
 * L'appelant doit donc laisser tomber le rideau dès qu'il coupe le keep-awake
 * (sinon le tap de réveil atterrit sur l'écran de verrouillage).
 */
export function ScreenCurtain({
  visible,
  onWake,
}: {
  visible: boolean;
  onWake: () => void;
}): ReactElement | null {
  if (!visible) return null;

  return (
    <Pressable
      onPress={onWake}
      testID="screen-curtain"
      accessibilityRole="button"
      accessibilityLabel={t('outing.curtainWake')}
      style={styles.curtain}>
      <Text style={styles.hint}>{t('outing.curtainHint')}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  curtain: {
    // `absoluteFill` et pas `absoluteFillObject` : seul le premier est typé
    // dans cette version de React Native (même objet, même remplissage).
    ...StyleSheet.absoluteFill,
    backgroundColor: '#000000', // fixe : rideau OLED (noir absolu, pixels éteints)
    alignItems: 'center',
    justifyContent: 'center',
    // Au-dessus des bandeaux, pilules et de la carte : le voile doit tout
    // couvrir. `elevation` double le zIndex pour Android, où l'ordre de rendu
    // suit l'élévation (les pilules montent à 3, les bandeaux à 4).
    zIndex: 100,
    elevation: 100,
  },
  hint: {
    // fixe : gris très sombre — juste assez pour retrouver le geste dans le noir,
    // pas assez pour rallumer la dalle.
    color: '#555555',
    fontFamily: Fonts.sans,
    fontSize: 12,
  },
});
