import * as Location from 'expo-location';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { quantizeHeading, type LatLng } from '@epa/core';

/**
 * Coordination de la permission de localisation entre le hook (potentiellement
 * monté plusieurs fois) et les demandes explicites (puce « Autour de moi »,
 * onboarding). Le montage du hook ne déclenche AUCUN prompt : il lit l'état
 * courant. Le prompt est réservé à `requestLocationPermission`, appelé sur un
 * geste utilisateur clair — c'est le moment de « priming ».
 */
let permissionGranted = false;
const grantListeners = new Set<() => void>();

/**
 * Demande explicite de la permission de localisation (geste utilisateur).
 * Retourne `true` si accordée, et réveille le suivi dans les hooks montés.
 */
export async function requestLocationPermission(): Promise<boolean> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  const granted = status === 'granted';
  if (granted && !permissionGranted) {
    permissionGranted = true;
    grantListeners.forEach((notify) => notify());
  }
  return granted;
}

/**
 * Position et orientation de l'utilisateur pour l'affichage sur carte
 * (Explorer) : fix GPS continu en précision équilibrée (batterie) et
 * orientation « collante » — boussole prioritaire, repli cap GPS (seul
 * disponible au simulateur), on ne repasse jamais à null une fois connue.
 *
 * Le suivi ne démarre qu'une fois la permission accordée : au montage on la LIT
 * sans prompt (`getForegroundPermissionsAsync`), et on s'abonne aux demandes
 * explicites. Permission absente → fix null, sans insistance ni prompt spontané.
 * Le guidage garde sa propre logique (couplée au TrackMatcher).
 *
 * Le suivi (GPS + boussole) est coupé hors focus — un écran d'onglet reste monté
 * quand on passe à un autre onglet ou qu'un écran est poussé au-dessus (guidage),
 * il n'a alors aucune raison de continuer à consommer la batterie — et quand
 * `enabled` est faux (aucun consommateur à l'écran, ex. Explorer en mode liste).
 * Les valeurs déjà connues restent « collantes » : pas de flash au retour, le
 * suivi repart seul.
 */
export function useUserLocation(enabled: boolean = true): {
  fix: LatLng | null;
  orientation: number | null;
} {
  const [fix, setFix] = useState<LatLng | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  const [course, setCourse] = useState<number | null>(null);
  const [granted, setGranted] = useState(permissionGranted);

  // Focus de l'écran porteur : l'onglet reste monté en arrière-plan, seul
  // `useFocusEffect` distingue « visible » de « monté ».
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  // Lecture non intrusive au montage + abonnement aux demandes explicites.
  useEffect(() => {
    let cancelled = false;
    Location.getForegroundPermissionsAsync()
      .then(({ status }) => {
        if (cancelled || status !== 'granted') return;
        permissionGranted = true;
        setGranted(true);
      })
      .catch(() => {
        // Lecture impossible : on attend une demande explicite.
      });

    const onGrant = () => setGranted(true);
    grantListeners.add(onGrant);
    return () => {
      cancelled = true;
      grantListeners.delete(onGrant);
    };
  }, []);

  // Suivi position + orientation : permission accordée, écran au premier plan,
  // et au moins un consommateur (`enabled`).
  useEffect(() => {
    if (!granted || !focused || !enabled) return;
    let cancelled = false;
    let positionSub: Location.LocationSubscription | null = null;
    let headingSub: Location.LocationSubscription | null = null;

    (async () => {
      // Chaque abonnement est publié dans la variable lue par le cleanup
      // SEULEMENT après une garde anti-race : depuis le gating focus/`enabled`,
      // cet effet est relancé à chaque blur/focus et à chaque bascule
      // liste/carte, donc le cleanup peut très bien passer pendant un `await`.
      // Il ne verrait alors pas l'abonnement créé juste après, et le capteur
      // natif tournerait jusqu'à la mort du process — `cancelled` ne fait
      // taire que les setState, il n'arrête aucun capteur.
      const positionWatch = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 3000,
          distanceInterval: 5,
        },
        (loc) => {
          if (cancelled) return;
          setFix({ lat: loc.coords.latitude, lng: loc.coords.longitude });
          if (loc.coords.heading != null && loc.coords.heading >= 0) {
            setCourse(loc.coords.heading);
          }
        },
      );
      if (cancelled) {
        positionWatch.remove();
        return;
      }
      positionSub = positionWatch;

      try {
        const headingWatch = await Location.watchHeadingAsync((h) => {
          if (cancelled) return;
          const value = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
          // « Collant » : lectures invalides ignorées. Et quantifié à 3° —
          // sous ce pas, `quantizeHeading` rend le cap précédent à l'identique,
          // donc le setState bail et la carte ne se re-rend pas pour du bruit.
          if (value >= 0) setHeading((prev) => quantizeHeading(prev, value));
        });
        // Même garde : le catch ci-dessous ne couvre que l'ABSENCE de boussole
        // (le rejet de `watchHeadingAsync`), il ne change rien à ce repli.
        if (cancelled) {
          headingWatch.remove();
          return;
        }
        headingSub = headingWatch;
      } catch {
        // Pas de boussole (simulateur) : repli sur le cap GPS.
      }
    })();

    return () => {
      cancelled = true;
      positionSub?.remove();
      headingSub?.remove();
    };
  }, [granted, focused, enabled]);

  return { fix, orientation: heading ?? course };
}
