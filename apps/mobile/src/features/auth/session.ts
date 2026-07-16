import { createClient } from '@epa/api-client';
import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';

import {
  clearAllCache,
  readApiCache,
  setCacheNamespace,
  writeApiCache,
} from '@/lib/api-cache';

/**
 * Session utilisateur : tokens dans le trousseau (expo-secure-store),
 * access token mirroré en mémoire pour signer chaque requête, refresh
 * transparent au démarrage.
 */

export const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8781/v1';

const ACCESS_KEY = 'epa.accessToken';
const REFRESH_KEY = 'epa.refreshToken';
// Dernier utilisateur connu : sert à rétablir le cloisonnement du cache
// disque au démarrage hors ligne (avant même de pouvoir joindre /me).
const USER_ID_KEY = 'epa.userId';

let accessToken: string | null = null;

/**
 * Un seul refresh en vol à la fois : deux requêtes qui reçoivent 401
 * simultanément partageraient sinon le même refresh token opaque, et le
 * serveur, détectant une réutilisation, révoquerait toute la session.
 */
let refreshInFlight: Promise<boolean> | null = null;

/**
 * Fetch avec rafraîchissement transparent : sur un 401 hors routes d'auth,
 * tente une rotation du refresh token puis rejoue la requête une fois.
 */
const authAwareFetch: typeof fetch = async (input, init) => {
  const request = input instanceof Request ? input : new Request(input, init);
  const retryRequest = request.clone();

  const response = await fetch(request);
  if (response.status !== 401 || request.url.includes('/auth/')) {
    return response;
  }
  if (!(await tryRefresh())) {
    return response;
  }
  retryRequest.headers.set('Authorization', `Bearer ${accessToken}`);
  return fetch(retryRequest);
};

export const api = createClient(BASE_URL, { fetch: authAwareFetch });
api.use({
  onRequest({ request }) {
    if (accessToken) {
      request.headers.set('Authorization', `Bearer ${accessToken}`);
    }
    return request;
  },
});

async function saveTokens(pair: { accessToken: string; refreshToken: string }) {
  accessToken = pair.accessToken;
  await SecureStore.setItemAsync(ACCESS_KEY, pair.accessToken);
  await SecureStore.setItemAsync(REFRESH_KEY, pair.refreshToken);
}

async function clearTokens() {
  accessToken = null;
  setCacheNamespace(null);
  await SecureStore.deleteItemAsync(ACCESS_KEY);
  await SecureStore.deleteItemAsync(REFRESH_KEY);
  await SecureStore.deleteItemAsync(USER_ID_KEY);
}

/**
 * Active le cloisonnement du cache pour l'utilisateur et persiste son id :
 * indispensable pour retrouver son cache au prochain démarrage hors ligne.
 */
async function bindUser(user: SessionUser) {
  setCacheNamespace(user.id);
  await SecureStore.setItemAsync(USER_ID_KEY, user.id);
}

/** Jeton d'accès courant, pour signer une requête hors du client typé
 * (ex. téléchargement de fichier GPX). `null` si déconnecté. */
export function getAccessToken(): string | null {
  return accessToken;
}

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
}

interface SessionState {
  status: 'loading' | 'signedOut' | 'signedIn';
  user: SessionUser | null;
  /** Code d'erreur API (clé i18n auth.errors.*) de la dernière action. */
  errorCode: string | null;
  bootstrap: () => Promise<void>;
  register: (email: string, password: string, displayName: string) => Promise<boolean>;
  login: (email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
}

export const useSession = create<SessionState>((set) => ({
  status: 'loading',
  user: null,
  errorCode: null,

  bootstrap: async () => {
    accessToken = await SecureStore.getItemAsync(ACCESS_KEY);
    if (!accessToken) {
      set({ status: 'signedOut', user: null });
      return;
    }
    // Rétablit le cloisonnement du cache avant toute lecture hors ligne :
    // sans réseau on lit le profil sous le namespace du dernier utilisateur.
    const lastUserId = await SecureStore.getItemAsync(USER_ID_KEY);
    if (lastUserId) setCacheNamespace(lastUserId);
    try {
      // `api.GET` passe par authAwareFetch : un 401 déclenche déjà un refresh
      // transparent et rejoue la requête. Un 401 qui persiste ici signe donc
      // une session définitivement invalide.
      const me = await api.GET('/me');
      if (me.data) {
        await bindUser(me.data);
        writeApiCache('me', me.data);
        set({ status: 'signedIn', user: me.data, errorCode: null });
        return;
      }
      if (me.response.status === 401) {
        await clearTokens();
        set({ status: 'signedOut', user: null });
        return;
      }
      // Erreur serveur temporaire (5xx…) : on ne déconnecte pas, on sert le
      // profil en cache plutôt que d'éjecter le randonneur sur une panne.
      restoreFromCache(set);
    } catch {
      // Réseau indisponible : on reste « connecté » avec le profil en
      // cache plutôt que de déconnecter le randonneur en pleine montagne.
      restoreFromCache(set);
    }
  },

  register: async (email, password, displayName) => {
    set({ errorCode: null });
    try {
      const res = await api.POST('/auth/register', {
        body: { email, password, displayName },
      });
      if (res.error) {
        set({ errorCode: res.error.code ?? 'unknown' });
        return false;
      }
      await saveTokens(res.data);
      return await loadUser(set);
    } catch {
      set({ errorCode: 'network' });
      return false;
    }
  },

  login: async (email, password) => {
    set({ errorCode: null });
    try {
      const res = await api.POST('/auth/login', { body: { email, password } });
      if (res.error) {
        set({ errorCode: res.error.code ?? 'unknown' });
        return false;
      }
      await saveTokens(res.data);
      return await loadUser(set);
    } catch {
      set({ errorCode: 'network' });
      return false;
    }
  },

  logout: async () => {
    // Révocation serveur best-effort AVANT le nettoyage local : on tente
    // d'invalider le refresh token opaque côté serveur, mais une panne
    // réseau/serveur ne doit jamais bloquer la déconnexion locale.
    const refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
    if (refreshToken) {
      try {
        await api.POST('/auth/logout', { body: { refreshToken } });
      } catch {
        // Ignoré : la déconnexion locale reste prioritaire.
      }
    }
    // Purge dure du cache disque AVANT d'effacer les tokens : garantie RGPD
    // qu'aucune donnée perso (profil, favoris, checkpoints) ne survit au
    // changement de compte sur l'appareil.
    clearAllCache();
    await clearTokens();
    set({ status: 'signedOut', user: null, errorCode: null });
  },
}));

/** Restaure la session depuis le profil en cache (réseau/serveur indispo). */
function restoreFromCache(set: (partial: Partial<SessionState>) => void): void {
  const cached = readApiCache('me');
  if (cached) {
    const user = cached.data as SessionUser;
    setCacheNamespace(user.id);
    set({ status: 'signedIn', user, errorCode: null });
  } else {
    set({ status: 'signedOut', user: null });
  }
}

async function loadUser(
  set: (partial: Partial<SessionState>) => void,
): Promise<boolean> {
  const me = await api.GET('/me');
  if (!me.data) {
    set({ errorCode: 'unknown' });
    return false;
  }
  await bindUser(me.data);
  writeApiCache('me', me.data);
  set({ status: 'signedIn', user: me.data, errorCode: null });
  return true;
}

async function tryRefresh(): Promise<boolean> {
  // Sérialisé : si un refresh est déjà en vol, on attend son résultat au lieu
  // d'en lancer un second avec le même refresh token (→ révocation session).
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = doRefresh();
  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

async function doRefresh(): Promise<boolean> {
  const refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
  if (!refreshToken) return false;
  try {
    const res = await api.POST('/auth/refresh', { body: { refreshToken } });
    if (res.error) return false;
    await saveTokens(res.data);
    return true;
  } catch {
    return false;
  }
}
