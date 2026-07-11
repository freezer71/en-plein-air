import { Image, StyleSheet, View, useWindowDimensions } from 'react-native';

/** Côté de la tuile en points — la texture du site fait 420 px CSS. */
const TILE = 420;

/**
 * Courbes de niveau en filigrane — la texture d'arrière-plan du site web
 * (même SVG, rasterisé). Tuilage manuel : resizeMode="repeat" ne répète pas
 * sous la New Architecture. À placer juste après le fond de l'écran.
 */
export function Contours({ opacity = 1 }: { opacity?: number }) {
  const { width, height } = useWindowDimensions();
  const tiles: { left: number; top: number }[] = [];
  for (let top = 0; top < height; top += TILE) {
    for (let left = 0; left < width; left += TILE) {
      tiles.push({ left, top });
    }
  }

  return (
    <View style={[StyleSheet.absoluteFill, styles.clip, { opacity }]} pointerEvents="none">
      {tiles.map(({ left, top }) => (
        <Image
          key={`${left}-${top}`}
          source={require('@/assets/images/contours.png')}
          accessible={false}
          style={[styles.tile, { left, top }]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
  tile: {
    position: 'absolute',
    width: TILE,
    height: TILE,
  },
});
