import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

import type { LatLng } from '@epa/core';

/**
 * Position et orientation de l'utilisateur pour l'affichage sur carte
 * (Explorer) : fix GPS continu en précision équilibrée (batterie) et
 * orientation « collante » — boussole prioritaire, repli cap GPS (seul
 * disponible au simulateur), on ne repasse jamais à null une fois connue.
 * Permission refusée → fix null, sans insistance.
 * Le guidage garde sa propre logique (couplée au TrackMatcher).
 */
export function useUserLocation(): {
  fix: LatLng | null;
  orientation: number | null;
} {
  const [fix, setFix] = useState<LatLng | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  const [course, setCourse] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    let positionSub: Location.LocationSubscription | null = null;
    let headingSub: Location.LocationSubscription | null = null;

    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (cancelled || status !== 'granted') return;

      positionSub = await Location.watchPositionAsync(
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

      try {
        headingSub = await Location.watchHeadingAsync((h) => {
          if (cancelled) return;
          const value = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
          if (value >= 0) setHeading(value);
        });
      } catch {
        // Pas de boussole (simulateur) : repli sur le cap GPS.
      }
    })();

    return () => {
      cancelled = true;
      positionSub?.remove();
      headingSub?.remove();
    };
  }, []);

  return { fix, orientation: heading ?? course };
}
