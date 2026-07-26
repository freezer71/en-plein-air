import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';

import { elapsedMs, formatClock, type OutingTimer } from '@epa/core';
import { ThemedText } from '@/components/themed-text';
import { Fonts } from '@/constants/theme';

/**
 * Chrono de la sortie, isolé dans son propre composant : le tick 1 Hz vit ICI.
 * Porté par l'écran de guidage, le même `setInterval` re-rendait chaque seconde
 * tout l'arbre (carte, marqueurs, bandeaux, feuilles) — du CPU donc de la
 * batterie brûlés en montagne pour six caractères qui changent. Isolé, seul ce
 * texte se re-rend.
 *
 * Le style est volontairement dupliqué depuis l'écran (`statValue`) plutôt
 * qu'exporté d'une route : le chrono doit rester aligné sur ses deux voisines
 * (distance restante, écart au tracé), et les routes n'exportent rien.
 */
export function OutingClock({ timer, dimmed }: { timer: OutingTimer; dimmed?: boolean }) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  return (
    <ThemedText
      style={styles.statValue}
      testID="outing-elapsed"
      themeColor={dimmed ? 'textSecondary' : undefined}
      numberOfLines={1}
      adjustsFontSizeToFit>
      {formatClock(elapsedMs(timer, nowMs))}
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  statValue: {
    fontFamily: Fonts.display,
    fontSize: 38,
    lineHeight: 44,
    fontVariant: ['tabular-nums'],
  },
});
