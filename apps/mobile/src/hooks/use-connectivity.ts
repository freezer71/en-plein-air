import { useEffect, useState } from 'react';

/**
 * Connectivité réseau observée via `@react-native-community/netinfo`, chargé
 * défensivement (comme expo-haptics ou le module natif MapLibre) : si le module
 * manque, on considère l'appareil en ligne — la connectivité ne doit jamais
 * bloquer l'app ni masquer du contenu à tort.
 *
 * `offline` est *strict* : vrai seulement quand NetInfo affirme explicitement
 * l'absence de lien (`isConnected === false`) ou d'accès Internet
 * (`isInternetReachable === false`). Les états inconnus (`null`) restent « en
 * ligne » — mieux vaut ne pas afficher de bandeau que d'en afficher un faux.
 */

type NetInfoState = {
  isConnected: boolean | null;
  isInternetReachable: boolean | null;
};

type NetInfoModule = {
  addEventListener(listener: (state: NetInfoState) => void): () => void;
  fetch(): Promise<NetInfoState>;
};

let netinfo: NetInfoModule | null = null;
try {
  const mod = require('@react-native-community/netinfo');
  // Interop CJS/ESM : le module expose son API en `default` selon le bundler.
  netinfo = (mod?.default ?? mod) as NetInfoModule;
} catch {
  netinfo = null;
}

function isOffline(state: NetInfoState): boolean {
  return state.isConnected === false || state.isInternetReachable === false;
}

/** Indique si l'appareil est explicitement hors ligne (jamais bloquant). */
export function useConnectivity(): { offline: boolean } {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (netinfo === null) return;
    let cancelled = false;

    // Lecture initiale : NetInfo n'émet pas toujours immédiatement à l'abonnement.
    netinfo
      .fetch()
      .then((state) => {
        if (!cancelled) setOffline(isOffline(state));
      })
      .catch(() => {
        // Sonde indisponible : on reste « en ligne » par défaut.
      });

    const unsubscribe = netinfo.addEventListener((state) => {
      setOffline(isOffline(state));
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  return { offline };
}
