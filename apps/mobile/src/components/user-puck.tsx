import { StyleSheet, Text, View } from 'react-native';

import { useColorScheme } from '@/hooks/use-color-scheme';

/**
 * Pointeur de position de l'utilisateur : disque vert sapin bordé blanc,
 * ▲ tourné vers `rotationDeg` (orientation dans le repère de la carte —
 * absolue sur une carte nord en haut). Null → simple point sans direction.
 *
 * Sur carte sombre, le vert sapin se fondrait dans le fond : on éclaircit le
 * disque pour garder le pointeur bien détaché (l'API ne change pas).
 */
export function UserPuck({ rotationDeg }: { rotationDeg: number | null }) {
  // useColorScheme (maison) renvoie strictement 'light' | 'dark' (jamais null) :
  // le test === 'dark' reste cohérent avec le nouveau hook de thème.
  const dark = useColorScheme() === 'dark';
  // Dark-aware volontaire : le vert sapin (encre) s'éclaircit sur carte sombre
  // pour que le pointeur reste détaché du fond. Seul le disque varie.
  const fill = dark ? '#3a6b4d' : '#1e3a2b';

  // Purement décoratif : ne doit jamais intercepter un tap destiné à un
  // marqueur voisin (pilule de sentier au même point de départ, par ex.).
  if (rotationDeg == null) {
    return (
      <View
        style={[styles.dot, { backgroundColor: fill }]}
        testID="user-puck"
        pointerEvents="none"
      />
    );
  }
  return (
    <View
      testID="user-puck"
      pointerEvents="none"
      style={[
        styles.puck,
        { backgroundColor: fill, transform: [{ rotate: `${Math.round(rotationDeg)}deg` }] },
      ]}>
      <Text style={styles.arrow}>▲</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2.5,
    borderColor: '#ffffff', // fixe : liseré blanc (détache le point GPS de tout fond)
    shadowColor: '#000000', // fixe : ombre portée, noire quel que soit le thème
    shadowOpacity: 0.3,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  puck: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2.5,
    borderColor: '#ffffff', // fixe : liseré blanc (détache le pointeur de tout fond)
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000', // fixe : ombre portée, noire quel que soit le thème
    shadowOpacity: 0.3,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  arrow: {
    color: '#ffffff', // fixe : flèche blanche sur le disque encre (point GPS)
    fontSize: 11,
    lineHeight: 13,
    fontWeight: '700',
  },
});
