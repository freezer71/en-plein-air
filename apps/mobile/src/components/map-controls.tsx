import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { CompassIcon, MountainIcon } from '@/components/icons';
import { PressableScale } from '@/components/ui/pressable-scale';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';
import { useMapStyle } from '@/lib/map-styles';

/** Glyphe clair posé sur un bouton actif (fond vert sapin), clair et sombre. */
const ACTIVE_FG = '#f6f3ea';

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
 * Colonne de contrôles flottants des cartes : relief, zoom, recadrage sur le
 * tracé, orientation, recentrage. Pilules adaptées au thème (crème en clair,
 * encre en sombre) ; cibles tactiles de 44 pt ; retour haptique sur les
 * bascules, aucun sur le zoom répétitif.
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
  const theme = useTheme();
  const reliefEnabled = useMapStyle((s) => s.reliefEnabled);
  const toggleRelief = useMapStyle((s) => s.toggleRelief);

  const face = { bg: theme.backgroundElement, border: theme.contour, fg: theme.text };

  return (
    <View style={styles.column} pointerEvents="box-none">
      <ControlButton
        face={face}
        label={reliefEnabled ? t('map.reliefOff') : t('map.reliefOn')}
        testID="map-relief"
        onPress={toggleRelief}
        haptic="selection"
        active={reliefEnabled}
        renderIcon={(color) => <MountainIcon size={20} color={color} />}
      />
      <ControlButton
        face={face}
        glyph="＋"
        label={t('map.zoomIn')}
        testID="map-zoom-in"
        onPress={onZoomIn}
      />
      <ControlButton
        face={face}
        glyph="－"
        label={t('map.zoomOut')}
        testID="map-zoom-out"
        onPress={onZoomOut}
      />
      {onFitTrail && (
        <ControlButton
          face={face}
          glyph="⛶"
          label={t('map.fitTrail')}
          testID="map-fit-trail"
          onPress={onFitTrail}
          haptic="selection"
        />
      )}
      {onToggleOrientation && (
        <ControlButton
          face={face}
          label={courseUp ? t('map.northUp') : t('map.courseUp')}
          testID="map-orientation"
          onPress={onToggleOrientation}
          haptic="selection"
          active={courseUp}
          renderIcon={(color) => <CompassIcon size={20} color={color} />}
        />
      )}
      {onRecenter && (
        <ControlButton
          face={face}
          glyph="⌖"
          label={t('map.recenter')}
          testID="map-recenter"
          onPress={onRecenter}
          haptic="selection"
          active={following}
          glyphStyle={styles.targetGlyph}
        />
      )}
    </View>
  );
}

function ControlButton({
  face,
  glyph,
  renderIcon,
  label,
  testID,
  onPress,
  active = false,
  glyphStyle,
  haptic,
}: {
  face: { bg: string; border: string; fg: string };
  glyph?: string;
  renderIcon?: (color: string) => ReactNode;
  label: string;
  testID: string;
  onPress: () => void;
  active?: boolean;
  glyphStyle?: object;
  haptic?: 'selection';
}) {
  const fg = active ? ACTIVE_FG : face.fg;
  return (
    <PressableScale
      onPress={onPress}
      {...(haptic ? { haptic } : {})}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      hitSlop={6}
      style={[
        styles.button,
        { backgroundColor: face.bg, borderColor: face.border },
        active && { backgroundColor: '#1e3a2b', borderColor: '#1e3a2b' },
      ]}>
      {renderIcon ? (
        renderIcon(fg)
      ) : (
        <Text style={[styles.glyph, { color: fg }, glyphStyle]}>{glyph}</Text>
      )}
    </PressableScale>
  );
}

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
    borderWidth: 1,
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  glyph: {
    fontSize: 18,
    fontWeight: '700',
  },
  targetGlyph: {
    fontSize: 22,
    lineHeight: 24,
  },
});
