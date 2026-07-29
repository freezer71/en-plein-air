import * as Location from 'expo-location';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import type { LatLng } from '@epa/core';

import { useCompassHeading } from '@/hooks/use-compass-heading';
import { useLocationPermissionGranted } from '@/hooks/use-location-permission';

/**
 * Position et orientation de l'utilisateur pour l'affichage sur carte
 * (Explorer) : fix GPS continu en précision équilibrée (batterie) et
 * orientation « collante » — boussole prioritaire (`useCompassHeading`),
 * repli cap GPS (seul disponible au simulateur), on ne repasse jamais à null
 * une fois connue.
 *
 * Le suivi ne démarre qu'une fois la permission accordée (`useLocationPermissionGranted`,
 * qui la LIT sans prompt au montage et s'abonne aux demandes explicites via
 * `requestLocationPermission`, dans `use-location-permission.ts`). Permission
 * absente → fix null, sans insistance ni prompt spontané. Le guidage garde sa
 * propre logique (couplée au TrackMatcher).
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
  const [course, setCourse] = useState<number | null>(null);
  const granted = useLocationPermissionGranted();
  const heading = useCompassHeading(enabled);

  // Focus de l'écran porteur : l'onglet reste monté en arrière-plan, seul
  // `useFocusEffect` distingue « visible » de « monté ».
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  // Suivi position : permission accordée, écran au premier plan, et au moins
  // un consommateur (`enabled`).
  useEffect(() => {
    if (!granted || !focused || !enabled) return;
    let cancelled = false;
    let positionSub: Location.LocationSubscription | null = null;

    (async () => {
      // L'abonnement est publié dans la variable lue par le cleanup SEULEMENT
      // après une garde anti-race : depuis le gating focus/`enabled`, cet
      // effet est relancé à chaque blur/focus et à chaque bascule liste/carte,
      // donc le cleanup peut très bien passer pendant un `await`. Il ne
      // verrait alors pas l'abonnement créé juste après, et le capteur natif
      // tournerait jusqu'à la mort du process — `cancelled` ne fait taire que
      // les setState, il n'arrête aucun capteur.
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
    })();

    return () => {
      cancelled = true;
      positionSub?.remove();
    };
  }, [granted, focused, enabled]);

  return { fix, orientation: heading ?? course };
}
