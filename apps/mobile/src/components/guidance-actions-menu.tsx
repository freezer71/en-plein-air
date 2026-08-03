import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import {
  CompassIcon,
  FullscreenIcon,
  LayersIcon,
  MinusIcon,
  MoonIcon,
  MountainIcon,
  PinIcon,
  PlusIcon,
  TentIcon,
} from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Radii, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';
import { MAP_STYLES, otherMapStyle, useMapStyle } from '@/lib/map-styles';

export interface GuidanceActionsMenuProps {
  open: boolean;
  onClose: () => void;
  onProfile: () => void;
  onBivouac: () => void;
  onMark: () => void;
  /** Marquer sa position exige un fix GPS : sinon la cellule est inerte. */
  canMark: boolean;
  onCurtain: () => void;
  /** Le rideau OLED n'a pas de sens à la pause (keep-awake relâché). */
  canCurtain: boolean;
  onToggleOrientation: () => void;
  courseUp: boolean;
  onFitTrail: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
}

/**
 * Menu d'actions du guidage : tout ce qui encombrait le bord de la carte
 * (pilules Profil, Bivouac, Marquer, Écran nuit, contrôles de carte) replié
 * derrière un seul bouton. En marche, la carte reste nue ; le menu ne s'ouvre
 * qu'à la demande, et se referme sur l'action.
 *
 * Overlay MAISON (`absoluteFill`) et non un `Modal` natif : le rideau OLED de
 * l'écran de guidage — un simple enfant du même arbre — doit pouvoir le
 * recouvrir, ce qu'un Modal natif interdirait (il flotte au-dessus de tout).
 * D'où aussi le zIndex 20, franchement sous les 100 du rideau.
 *
 * MONTÉ DANS LE CONTENEUR DE CARTE, pas à la racine de l'écran : le panneau
 * ci-dessous s'ancre à `bottom: 88` de son parent pour se poser juste au-dessus
 * du bouton qui l'ouvre, lequel vit à `bottom: 16` de la carte. Conséquence à
 * connaître : `absoluteFill` ne couvre alors QUE la carte, donc le scrim ne
 * neutralise pas le panneau du bas — c'est l'écran hôte qui s'en charge, en le
 * passant en `pointerEvents="none"` tant que ce menu est ouvert.
 *
 * Trois cellules ne referment PAS le menu : fond de carte, orientation et zoom
 * se règlent en regardant leur effet sur la carte, souvent en plusieurs coups.
 */
export function GuidanceActionsMenu({
  open,
  onClose,
  onProfile,
  onBivouac,
  onMark,
  canMark,
  onCurtain,
  canCurtain,
  onToggleOrientation,
  courseUp,
  onFitTrail,
  onZoomIn,
  onZoomOut,
}: GuidanceActionsMenuProps) {
  const theme = useTheme();
  const styleId = useMapStyle((s) => s.styleId);
  const toggleMapStyle = useMapStyle((s) => s.toggle);

  if (!open) return null;

  const targetStyle = MAP_STYLES[otherMapStyle(styleId)];

  const closeAfter = (action: () => void) => () => {
    action();
    onClose();
  };

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <Pressable
        style={styles.scrim}
        onPress={onClose}
        testID="guidance-actions-backdrop"
        accessibilityRole="button"
        accessibilityLabel={t('outing.close')}
      />

      <Animated.View
        entering={FadeInDown.duration(180)}
        style={[
          styles.panel,
          { backgroundColor: theme.backgroundElement, borderColor: theme.contour },
        ]}
        testID="guidance-actions-menu"
        accessibilityLabel={t('outing.actions')}>
        <View style={styles.grid}>
          <ActionCell
            label={t('outing.profileButton')}
            testID="guidance-action-profil"
            onPress={closeAfter(onProfile)}
            icon={<MountainIcon size={24} color={theme.text} />}
          />
          <ActionCell
            label={t('outing.actionBivouac')}
            testID="guidance-action-bivouac"
            onPress={closeAfter(onBivouac)}
            icon={<TentIcon size={24} color={theme.text} />}
          />
          <ActionCell
            label={t('outing.mark')}
            testID="guidance-action-marquer"
            onPress={closeAfter(onMark)}
            disabled={!canMark}
            icon={<PinIcon size={24} color={theme.text} />}
          />
          {canCurtain && (
            <ActionCell
              label={t('outing.curtain')}
              testID="guidance-action-nuit"
              onPress={closeAfter(onCurtain)}
              icon={<MoonIcon size={24} color={theme.text} />}
            />
          )}
          {/* Libellé = le fond VERS lequel on bascule, comme MapStyleToggle. */}
          <ActionCell
            label={t('outing.actionMapStyle', { label: t(targetStyle.shortKey) })}
            testID="guidance-action-fond"
            onPress={toggleMapStyle}
            icon={<LayersIcon size={24} color={theme.text} />}
          />
          <ActionCell
            label={courseUp ? t('map.northUp') : t('map.courseUp')}
            testID="guidance-action-orientation"
            onPress={onToggleOrientation}
            icon={<CompassIcon size={24} color={theme.text} />}
          />
          <ActionCell
            label={t('map.fitTrailShort')}
            testID="guidance-action-recadrer"
            onPress={closeAfter(onFitTrail)}
            icon={<FullscreenIcon size={24} color={theme.text} />}
          />
        </View>

        {/* Zoom : rangée pleine largeur fendue en deux, comme le stepper des
            cartes — un contrôle mécanique se manipule à répétition. */}
        <View style={[styles.zoomRow, { borderColor: theme.contour }]}>
          <PressableScale
            onPress={onZoomOut}
            testID="guidance-zoom-out"
            accessibilityRole="button"
            accessibilityLabel={t('map.zoomOut')}
            style={styles.zoomHalf}>
            <MinusIcon size={24} color={theme.text} />
          </PressableScale>
          <View style={[styles.zoomDivider, { backgroundColor: theme.contour }]} />
          <PressableScale
            onPress={onZoomIn}
            testID="guidance-zoom-in"
            accessibilityRole="button"
            accessibilityLabel={t('map.zoomIn')}
            style={styles.zoomHalf}>
            <PlusIcon size={24} color={theme.text} />
          </PressableScale>
        </View>
      </Animated.View>
    </View>
  );
}

/** Cellule de la grille : icône 24 surmontant son libellé, cible ≥ 64 pt. */
function ActionCell({
  label,
  testID,
  onPress,
  icon,
  disabled = false,
}: {
  label: string;
  testID: string;
  onPress: () => void;
  icon: ReactNode;
  disabled?: boolean;
}) {
  return (
    <PressableScale
      onPress={onPress}
      haptic="selection"
      disabled={disabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={[styles.cell, disabled && styles.cellDisabled]}>
      {icon}
      <ThemedText
        style={styles.cellLabel}
        numberOfLines={2}
        adjustsFontSizeToFit
        minimumFontScale={0.8}>
        {label}
      </ThemedText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  overlay: {
    // `absoluteFill` et pas `absoluteFillObject` : seul le premier est typé
    // dans cette version de React Native (même objet, même remplissage).
    ...StyleSheet.absoluteFill,
    // Au-dessus de la carte et des bandeaux (élévation 3-4), sous le rideau
    // OLED (100) : voir le commentaire de tête.
    zIndex: 20,
    elevation: 20,
  },
  scrim: {
    // `absoluteFill` et pas `absoluteFillObject` : seul le premier est typé
    // dans cette version de React Native (même objet, même remplissage).
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.35)', // fixe : scrim d'overlay
  },
  // Ancré bas-gauche, juste au-dessus du bouton qui l'ouvre.
  panel: {
    position: 'absolute',
    left: 16,
    bottom: 88,
    width: 260,
    borderWidth: 1,
    borderRadius: Radii.card,
    padding: Spacing.two,
    gap: Spacing.two,
    shadowColor: '#000000', // fixe : ombre portée
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 8,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  cell: {
    width: '50%',
    minHeight: 64,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.one,
  },
  cellDisabled: {
    opacity: 0.4,
  },
  cellLabel: {
    fontSize: 13,
    lineHeight: 16,
    textAlign: 'center',
  },
  zoomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radii.pill,
  },
  zoomHalf: {
    flex: 1,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomDivider: {
    width: 1,
    alignSelf: 'stretch',
  },
});
