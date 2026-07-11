import { Pressable, StyleSheet, Text, View } from 'react-native';

import { t } from '@/lib/i18n';

interface MapControlsProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  /** Recadrer sur le tracé (absent = bouton masqué). */
  onFitTrail?: () => void;
  /** Recentrer sur la position (absent = bouton masqué). */
  onRecenter?: () => void;
  /** Suivi de position engagé : le bouton recentrer passe en actif. */
  following?: boolean;
  /** Bascule carte orientée direction ⇄ nord en haut (absent = masqué). */
  onToggleOrientation?: () => void;
  /** Carte actuellement orientée selon la direction de marche. */
  courseUp?: boolean;
}

/**
 * Colonne de contrôles flottants des cartes : zoom, recadrage sur le tracé,
 * recentrage sur la position. Même langage visuel que MapStyleToggle
 * (pilules crème sur carte claire) ; cibles tactiles de 44 pt.
 */
export function MapControls({
  onZoomIn,
  onZoomOut,
  onFitTrail,
  onRecenter,
  following = false,
  onToggleOrientation,
  courseUp = false,
}: MapControlsProps) {
  return (
    <View style={styles.column} pointerEvents="box-none">
      <ControlButton glyph="＋" label={t('map.zoomIn')} testID="map-zoom-in" onPress={onZoomIn} />
      <ControlButton glyph="－" label={t('map.zoomOut')} testID="map-zoom-out" onPress={onZoomOut} />
      {onFitTrail && (
        <ControlButton
          glyph="⛶"
          label={t('map.fitTrail')}
          testID="map-fit-trail"
          onPress={onFitTrail}
        />
      )}
      {onToggleOrientation && (
        <ControlButton
          glyph={courseUp ? 'N' : '➤'}
          label={courseUp ? t('map.northUp') : t('map.courseUp')}
          testID="map-orientation"
          onPress={onToggleOrientation}
          glyphStyle={courseUp ? undefined : styles.recenterGlyph}
        />
      )}
      {onRecenter && (
        <ControlButton
          glyph="⌖"
          label={t('map.recenter')}
          testID="map-recenter"
          onPress={onRecenter}
          active={following}
          glyphStyle={styles.targetGlyph}
        />
      )}
    </View>
  );
}

function ControlButton({
  glyph,
  label,
  testID,
  onPress,
  active = false,
  glyphStyle,
}: {
  glyph: string;
  label: string;
  testID: string;
  onPress: () => void;
  active?: boolean;
  glyphStyle?: object;
}) {
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      hitSlop={6}
      style={[styles.button, active && styles.buttonActive]}>
      <Text style={[styles.glyph, active && styles.glyphActive, glyphStyle]}>{glyph}</Text>
    </Pressable>
  );
}

// Couleurs fixes : les contrôles flottent sur la carte (toujours claire),
// comme MapStyleToggle.
const styles = StyleSheet.create({
  column: {
    position: 'absolute',
    top: 52,
    right: 10,
    gap: 8,
  },
  button: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(246, 243, 234, 0.95)',
    borderWidth: 1,
    borderColor: '#d8d2c2',
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  buttonActive: {
    backgroundColor: '#1e3a2b',
    borderColor: '#1e3a2b',
  },
  glyph: {
    color: '#1e3a2b',
    fontSize: 18,
    fontWeight: '700',
  },
  glyphActive: {
    color: '#f6f3ea',
  },
  recenterGlyph: {
    transform: [{ rotate: '-45deg' }],
    fontSize: 16,
  },
  targetGlyph: {
    fontSize: 22,
    lineHeight: 24,
  },
});
