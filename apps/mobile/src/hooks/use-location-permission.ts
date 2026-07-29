import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

/**
 * Coordination de la permission de localisation entre les hooks (potentiellement
 * montés plusieurs fois) et les demandes explicites (puce « Autour de moi »,
 * onboarding). Le montage des hooks ne déclenche AUCUN prompt : ils lisent l'état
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
 * État courant de la permission de localisation, sans jamais déclencher de
 * prompt : lecture non intrusive au montage (`getForegroundPermissionsAsync`),
 * puis abonnement aux octrois déclenchés par `requestLocationPermission`
 * ailleurs dans l'app.
 */
export function useLocationPermissionGranted(): boolean {
  const [granted, setGranted] = useState(permissionGranted);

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

  return granted;
}
