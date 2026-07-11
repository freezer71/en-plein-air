import { StyleSheet, Text, View } from 'react-native';

/**
 * Pointeur de position de l'utilisateur : disque vert sapin bordé blanc,
 * ▲ tourné vers `rotationDeg` (orientation dans le repère de la carte —
 * absolue sur une carte nord en haut). Null → simple point sans direction.
 */
export function UserPuck({ rotationDeg }: { rotationDeg: number | null }) {
  // Purement décoratif : ne doit jamais intercepter un tap destiné à un
  // marqueur voisin (pilule de sentier au même point de départ, par ex.).
  if (rotationDeg == null) {
    return <View style={styles.dot} testID="user-puck" pointerEvents="none" />;
  }
  return (
    <View
      testID="user-puck"
      pointerEvents="none"
      style={[styles.puck, { transform: [{ rotate: `${Math.round(rotationDeg)}deg` }] }]}>
      <Text style={styles.arrow}>▲</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#1e3a2b',
    borderWidth: 2.5,
    borderColor: '#ffffff',
    shadowColor: '#000000',
    shadowOpacity: 0.3,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  puck: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#1e3a2b',
    borderWidth: 2.5,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.3,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  arrow: {
    color: '#ffffff',
    fontSize: 11,
    lineHeight: 13,
    fontWeight: '700',
  },
});
