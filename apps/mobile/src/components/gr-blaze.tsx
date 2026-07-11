import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

/** La balise GR blanc/rouge peinte sur les rochers — la marque du site web. */
export function GrBlaze({ width = 22 }: { width?: number }) {
  const theme = useTheme();
  const band = { width, height: Math.round(width * 0.31) };

  return (
    <View style={styles.mark} accessible={false}>
      <View style={[band, styles.white]} />
      <View style={[band, { backgroundColor: theme.blaze }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    borderRadius: 2,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  white: {
    backgroundColor: '#fffdf6',
  },
});
