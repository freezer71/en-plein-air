import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CompassIcon, MountainIcon, TentIcon } from '@/components/icons';
import { PressableScale } from '@/components/ui/pressable-scale';
import { INK_SOLID, ON_INK } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';
import { useMapStyle } from '@/lib/map-styles';

/** Glyphe posé sur un bouton actif (aplat vert sapin) — identique clair/sombre. */
const ACTIVE_FG = ON_INK;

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
  /**
   * Affiche les bascules relief et zones (défaut true). Le guidage les masque
   * pour ne garder qu'un HUD de marche : réglages de couches à froid, sur
   * l'Explorer et la fiche.
   */
  showLayerToggles?: boolean;
}

/**
 * Colonne de contrôles flottants des cartes : relief, zones, zoom, recadrage
 * sur le tracé, orientation, recentrage. Pilules adaptées au thème (crème en
 * clair, encre en sombre) ; cibles tactiles de 44 pt ; retour haptique sur les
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
  showLayerToggles = true,
}: MapControlsProps) {
  const theme = useTheme();
  const reliefEnabled = useMapStyle((s) => s.reliefEnabled);
  const toggleRelief = useMapStyle((s) => s.toggleRelief);
  const zonesEnabled = useMapStyle((s) => s.zonesEnabled);
  const toggleZones = useMapStyle((s) => s.toggleZones);

  const face = { bg: theme.backgroundElement, border: theme.contour, fg: theme.text };

  return (
    <View style={styles.column} pointerEvents="box-none">
      {showLayerToggles && (
        <>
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
            label={zonesEnabled ? t('map.zonesOff') : t('map.zonesOn')}
            testID="map-zones"
            onPress={toggleZones}
            haptic="selection"
            active={zonesEnabled}
            renderIcon={(color) => <TentIcon size={20} color={color} />}
          />
        </>
      )}
      <ZoomStepper face={face} onZoomIn={onZoomIn} onZoomOut={onZoomOut} />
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

/**
 * Zoom en un seul objet : une pilule fendue en deux moitiés de 44 pt plutôt que
 * deux pastilles distinctes — un contrôle mécanique se lit d'un coup d'œil et
 * libère une place dans la colonne.
 *
 * `Pressable` brut et non `PressableScale` : mettre une moitié à l'échelle
 * ferait bouger le contenu à l'intérieur d'une pilule immobile (et déborderait
 * du filet de séparation). Le retour tactile est donc une variation d'opacité
 * du glyphe ; le conteneur, lui, reste statique.
 */
function ZoomStepper({
  face,
  onZoomIn,
  onZoomOut,
}: {
  face: { bg: string; border: string; fg: string };
  onZoomIn: () => void;
  onZoomOut: () => void;
}) {
  return (
    <View style={[styles.stepper, { backgroundColor: face.bg, borderColor: face.border }]}>
      <Pressable
        onPress={onZoomIn}
        testID="map-zoom-in"
        accessibilityRole="button"
        accessibilityLabel={t('map.zoomIn')}
        // hitSlop dirigé vers l'extérieur seulement : un débord vers le bas
        // empiéterait sur la moitié voisine et rendrait la frontière ambiguë.
        hitSlop={{ top: 6, left: 6, right: 6 }}
        style={({ pressed }) => [styles.stepperHalf, pressed && styles.stepperHalfPressed]}>
        <Text style={[styles.glyph, { color: face.fg }]}>＋</Text>
      </Pressable>
      <Pressable
        onPress={onZoomOut}
        testID="map-zoom-out"
        accessibilityRole="button"
        accessibilityLabel={t('map.zoomOut')}
        hitSlop={{ bottom: 6, left: 6, right: 6 }}
        style={({ pressed }) => [
          styles.stepperHalf,
          styles.stepperHalfBottom,
          { borderTopColor: face.border },
          pressed && styles.stepperHalfPressed,
        ]}>
        <Text style={[styles.glyph, { color: face.fg }]}>－</Text>
      </Pressable>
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
        // Aplat encre vert sapin, identique clair/sombre : signale l'état actif
        // (suivi engagé, orientation course-up…). Tous les boutons partagent le
        // même gabarit de 44 pt — une pastille agrandie pour « faire principal »
        // a été essayée puis abandonnée : elle désalignait la colonne.
        active && { backgroundColor: INK_SOLID, borderColor: INK_SOLID },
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
    // 47 = pilule de fond (top 10, ~29 de haut) + le même gap de 8 qu'entre les
    // boutons : la colonne prolonge le rythme vertical au lieu de flotter.
    top: 47,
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
    shadowColor: '#000000', // fixe : ombre portée, noire quel que soit le thème
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  // Pilule de zoom : fond, bordure et ombre vivent sur le seul conteneur.
  // PAS d'`overflow: 'hidden'` : sur iOS il pose `clipsToBounds` sur cette même
  // vue, ce qui rognerait l'ombre portée (RN ne l'épargne que pour la propriété
  // `boxShadow`) — la pilule serait la seule à flotter à plat. Aucun besoin de
  // détourage ici : les moitiés n'ont pas de fond propre et le filet qui les
  // sépare tombe à mi-hauteur, là où la pilule est à sa largeur pleine.
  stepper: {
    width: 44,
    borderRadius: 22,
    borderWidth: 1,
    shadowColor: '#000000', // fixe : ombre portée, noire quel que soit le thème
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  stepperHalf: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperHalfBottom: {
    // Filet de séparation entre les deux moitiés.
    borderTopWidth: 1,
  },
  stepperHalfPressed: {
    opacity: 0.4,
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
