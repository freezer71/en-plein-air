import * as Location from 'expo-location';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { quantizeHeading } from '@epa/core';

import { useLocationPermissionGranted } from '@/hooks/use-location-permission';

/**
 * Cap boussole « collant » : lectures invalides ignorées, jamais de retour à
 * `null` une fois une valeur connue. Ne démarre le capteur que permission
 * accordée, écran au premier plan, et `enabled` — c'est ce gating par
 * `granted` (et sa présence dans les deps) qui garantit que l'abonnement
 * (re)démarre dès que la permission passe à granted, y compris si le hook a
 * été monté avant l'octroi.
 */
export function useCompassHeading(enabled: boolean = true): number | null {
  const granted = useLocationPermissionGranted();
  const [heading, setHeading] = useState<number | null>(null);

  // Focus de l'écran porteur : l'onglet/l'écran reste monté en arrière-plan,
  // seul `useFocusEffect` distingue « visible » de « monté ».
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  useEffect(() => {
    if (!granted || !focused || !enabled) return;
    let cancelled = false;
    let headingSub: Location.LocationSubscription | null = null;

    (async () => {
      try {
        // L'abonnement n'est publié dans la variable lue par le cleanup
        // SEULEMENT après une garde anti-race : depuis le gating focus/`enabled`
        // /`granted`, cet effet est relancé à chaque blur/focus, bascule
        // liste/carte ou octroi de permission, donc le cleanup peut très bien
        // passer pendant un `await`. Il ne verrait alors pas l'abonnement créé
        // juste après, et le capteur natif tournerait jusqu'à la mort du
        // process — `cancelled` ne fait taire que les setState, il n'arrête
        // aucun capteur.
        const headingWatch = await Location.watchHeadingAsync((h) => {
          if (cancelled) return;
          const value = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
          // « Collant » : lectures invalides ignorées. Et quantifié à 3° —
          // sous ce pas, `quantizeHeading` rend le cap précédent à l'identique,
          // donc le setState bail et la carte ne se re-rend pas pour du bruit.
          if (value >= 0) setHeading((prev) => quantizeHeading(prev, value));
        });
        // Même garde qu'au-dessus, précisée ici : le catch plus bas ne couvre
        // que l'ABSENCE de boussole (le rejet de `watchHeadingAsync`), il ne
        // change rien à ce repli si l'abonnement a bien été créé entretemps.
        if (cancelled) {
          headingWatch.remove();
          return;
        }
        headingSub = headingWatch;
      } catch {
        // Pas de boussole (simulateur) : repli sur le cap GPS côté appelant.
      }
    })();

    return () => {
      cancelled = true;
      headingSub?.remove();
    };
  }, [granted, focused, enabled]);

  return heading;
}
