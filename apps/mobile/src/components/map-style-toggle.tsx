import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';

import { PressableScale } from '@/components/ui/pressable-scale';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';
import { MAP_STYLES, otherMapStyle, useMapStyle } from '@/lib/map-styles';

/**
 * Mention d'attribution du fond de carte actif (ODbL OSM ou Licence Ouverte
 * IGN selon le fond affiché). CONTRAINTE LICENCE : doit rester rendue quel
 * que soit l'écran — jamais masquée, même quand les autres surcouches carte
 * (pilule, contrôles) sont pilotées par l'écran plutôt que par `TrailMap`.
 * « Rendue » ne suffit pas : elle doit rester VISIBLE, donc aucun objet
 * flottant de l'écran hôte ne doit se poser dessus — d'où `style`.
 *
 * `style` est fusionné EN DERNIER : un écran qui pose ses propres boutons dans
 * le coin bas-droite peut donc déplacer la mention hors de leur emprise (voir
 * `TrailMap` en `externalControls`). Omis, la position par défaut est
 * inchangée — les autres écrans n'ont rien à faire.
 */
export function MapAttribution({ style }: { style?: StyleProp<TextStyle> }) {
  const theme = useTheme();
  const styleId = useMapStyle((s) => s.styleId);
  const attribution = MAP_STYLES[styleId].attribution ?? null;

  if (!attribution) return null;
  return (
    <Text
      style={[
        styles.attribution,
        { color: theme.textSecondary, backgroundColor: theme.background + 'cc' },
        style,
      ]}>
      {attribution}
    </Text>
  );
}

/**
 * Pilule de bascule du fond de carte, posée en surimpression des cartes.
 * Affiche le fond vers lequel on bascule (« IGN » quand la carte libre est
 * active, et inversement). Couleurs adaptées au thème (crème en clair, encre
 * en sombre) pour rester lisible sur une carte devenue sombre.
 */
export function MapStyleToggle() {
  const theme = useTheme();
  const styleId = useMapStyle((s) => s.styleId);
  const toggle = useMapStyle((s) => s.toggle);
  const target = MAP_STYLES[otherMapStyle(styleId)];

  return (
    <>
      <PressableScale
        haptic="selection"
        onPress={toggle}
        testID="map-style-toggle"
        accessibilityRole="button"
        accessibilityLabel={t('map.toggleTo', { label: t(target.labelKey) })}
        style={[
          styles.button,
          { backgroundColor: theme.backgroundElement, borderColor: theme.contour },
        ]}>
        <Text style={[styles.text, { color: theme.text }]}>{t(target.shortKey)}</Text>
      </PressableScale>
      <MapAttribution />
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    top: 10,
    right: 10,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    shadowColor: '#000000', // fixe : ombre portée, noire quel que soit le thème
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  text: {
    fontSize: 12,
    fontWeight: '700',
  },
  // Relevée au-dessus du wordmark MapLibre (bas-gauche) pour cohabiter sans le
  // chevaucher — auparavant collée en bas à gauche, elle le recouvrait.
  attribution: {
    // Bas-DROITE : le wordmark MapLibre occupe le bas-gauche, on ne le recouvre
    // plus (les contrôles carte sont en haut-droite, ce coin est libre).
    // Relevée à 44 : sur la fiche, la feuille de contenu chevauche le bas du
    // header carte (~16 pt + arrondi) et masquait l'attribution à 24.
    position: 'absolute',
    bottom: 44,
    right: 8,
    fontSize: 10,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
    overflow: 'hidden',
  },
});
