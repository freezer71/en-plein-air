import { createClient } from '@epa/api-client';
import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';

import { readApiCache, writeApiCache } from '@/lib/api-cache';

/**
 * Session utilisateur : tokens dans le trousseau (expo-secure-store),
 * access token mirroré en mémoire pour signer chaque requête, refresh
 * transparent au démarrage.
 */

export const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8781/v1';

const ACCESS_KEY = 'epa.accessToken';
const REFRESH_KEY = 'epa.refreshToken';

let accessToken: string | null = null;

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
  await SecureStore.deleteItemAsync(ACCESS_KEY);
  await SecureStore.deleteItemAsync(REFRESH_KEY);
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
    try {
      const me = await api.GET('/me');
      if (me.data) {
        writeApiCache('me', me.data);
        set({ status: 'signedIn', user: me.data, errorCode: null });
        return;
      }
      // Access token expiré : tentative de refresh puis nouvel essai.
      if (await tryRefresh()) {
        const retry = await api.GET('/me');
        if (retry.data) {
          writeApiCache('me', retry.data);
          set({ status: 'signedIn', user: retry.data, errorCode: null });
          return;
        }
      }
      await clearTokens();
      set({ status: 'signedOut', user: null });
    } catch {
      // Réseau indisponible : on reste « connecté » avec le profil en
      // cache plutôt que de déconnecter le randonneur en pleine montagne.
      const cached = readApiCache('me');
      if (cached) {
        set({ status: 'signedIn', user: cached.data as SessionUser, errorCode: null });
      } else {
        set({ status: 'signedOut', user: null });
      }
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
    await clearTokens();
    set({ status: 'signedOut', user: null, errorCode: null });
  },
}));

async function loadUser(
  set: (partial: Partial<SessionState>) => void,
): Promise<boolean> {
  const me = await api.GET('/me');
  if (!me.data) {
    set({ errorCode: 'unknown' });
    return false;
  }
  set({ status: 'signedIn', user: me.data, errorCode: null });
  return true;
}

async function tryRefresh(): Promise<boolean> {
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
