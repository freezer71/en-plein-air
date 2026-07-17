import { Pressable, StyleSheet, Text } from 'react-native';

import { t } from '@/lib/i18n';
import { MAP_STYLES, otherMapStyle, useMapStyle } from '@/lib/map-styles';

/**
 * Pilule de bascule du fond de carte, posée en surimpression des cartes.
 * Affiche le fond vers lequel on bascule (« IGN » quand la carte libre est
 * active, et inversement).
 */
export function MapStyleToggle() {
  const styleId = useMapStyle((s) => s.styleId);
  const toggle = useMapStyle((s) => s.toggle);
  const target = MAP_STYLES[otherMapStyle(styleId)];
  const attribution = MAP_STYLES[styleId].attribution ?? null;

  return (
    <>
      <Pressable
        onPress={toggle}
        testID="map-style-toggle"
        accessibilityLabel={t('map.toggleTo', { label: t(target.labelKey) })}
        style={styles.button}>
        <Text style={styles.text}>{t(target.shortKey)}</Text>
      </Pressable>
      {attribution && <Text style={styles.attribution}>{attribution}</Text>}
    </>
  );
}

// Couleurs fixes : la pilule flotte sur la carte (toujours claire), comme
// les marqueurs-pilules de l'explorateur.
const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    top: 10,
    right: 10,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: 'rgba(246, 243, 234, 0.95)',
    borderWidth: 1,
    borderColor: '#d8d2c2',
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  text: {
    color: '#1e3a2b',
    fontSize: 12,
    fontWeight: '700',
  },
  attribution: {
    // Bas-DROITE : le wordmark MapLibre occupe le bas-gauche, on ne le recouvre
    // plus (les contrôles carte sont en haut-droite, ce coin est libre).
    position: 'absolute',
    bottom: 4,
    right: 8,
    fontSize: 10,
    color: '#1e3a2b',
    backgroundColor: 'rgba(246, 243, 234, 0.8)',
    paddingHorizontal: 4,
    borderRadius: 4,
    overflow: 'hidden',
  },
});
