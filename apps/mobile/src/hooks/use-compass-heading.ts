import * as Location from 'expo-location';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { quantizeHeading } from '@epa/core';

import { useLocationPermissionGranted } from '@/hooks/use-location-permission';

// Relances de l'abonnement boussole après un échec (rejet au démarrage ou
// erreur du flux natif en cours de route) : le capteur peut n'être
// indisponible que transitoirement, notamment juste après le lancement.
// Tentatives épuisées → le repli cap GPS s'installe côté appelant.
const RETRY_DELAYS_MS = [2000, 5000, 10000];

/**
 * Cap boussole « collant » : lectures invalides ignorées, jamais de retour à
 * `null` une fois une valeur connue. Ne démarre le capteur que permission
 * accordée, écran au premier plan, et `enabled` — c'est ce gating par
 * `granted` (et sa présence dans les deps) qui garantit que l'abonnement
 * (re)démarre dès que la permission passe à granted, y compris si le hook a
 * été monté avant l'octroi.
 *
 * Les échecs ne sont plus silencieux : l'`errorHandler` de `watchHeadingAsync`
 * capte les erreurs du flux natif émises APRÈS le démarrage (la promesse est
 * alors déjà résolue, un try/catch seul ne voit rien), et chaque échec —
 * démarrage comme flux — est retenté avec un délai croissant avant
 * d'abandonner au repli cap GPS.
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
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    // Diagnostic DEV : tracer les premières lectures (valides ou -1) et toutes
    // les erreurs dans Metro — le simulateur n'a pas de boussole, seul un
    // device réel exerce ce chemin.
    let devReadingsLogged = 0;

    const scheduleRetry = (reason: string) => {
      const delay = RETRY_DELAYS_MS[attempt];
      if (delay == null) {
        if (__DEV__) console.log(`[boussole] abandon après ${attempt} tentatives : ${reason}`);
        return;
      }
      attempt += 1;
      if (__DEV__) console.log(`[boussole] échec (${reason}), relance dans ${delay} ms`);
      retryTimer = setTimeout(() => void subscribe(), delay);
    };

    const subscribe = async () => {
      try {
        // L'abonnement n'est publié dans la variable lue par le cleanup
        // SEULEMENT après une garde anti-race : depuis le gating focus/`enabled`
        // /`granted`, cet effet est relancé à chaque blur/focus, bascule
        // liste/carte ou octroi de permission, donc le cleanup peut très bien
        // passer pendant un `await`. Il ne verrait alors pas l'abonnement créé
        // juste après, et le capteur natif tournerait jusqu'à la mort du
        // process — `cancelled` ne fait taire que les setState, il n'arrête
        // aucun capteur.
        const headingWatch = await Location.watchHeadingAsync(
          (h) => {
            if (cancelled) return;
            if (__DEV__ && devReadingsLogged < 3) {
              devReadingsLogged += 1;
              console.log(
                `[boussole] lecture true=${h.trueHeading} mag=${h.magHeading} précision=${h.accuracy}`,
              );
            }
            const value = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
            // « Collant » : lectures invalides ignorées. Et quantifié à 3° —
            // sous ce pas, `quantizeHeading` rend le cap précédent à l'identique,
            // donc le setState bail et la carte ne se re-rend pas pour du bruit.
            if (value >= 0) setHeading((prev) => quantizeHeading(prev, value));
          },
          (reason) => {
            // Erreur du flux natif après démarrage : l'abonnement est mort, on
            // le jette et on retente — sans ce handler, l'échec serait invisible.
            if (cancelled) return;
            headingSub?.remove();
            headingSub = null;
            scheduleRetry(reason);
          },
        );
        // Même garde qu'au-dessus : si le cleanup est passé pendant l'await,
        // l'abonnement tout juste créé doit être fermé ici même.
        if (cancelled) {
          headingWatch.remove();
          return;
        }
        headingSub = headingWatch;
      } catch (error) {
        // Rejet au démarrage : pas de boussole (simulateur) ou capteur
        // momentanément indisponible — on retente avant d'abandonner.
        if (cancelled) return;
        scheduleRetry(String(error));
      }
    };

    void subscribe();

    return () => {
      cancelled = true;
      if (retryTimer != null) clearTimeout(retryTimer);
      headingSub?.remove();
    };
  }, [granted, focused, enabled]);

  return heading;
}
