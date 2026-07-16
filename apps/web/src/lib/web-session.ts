"use client";

import { createClient } from "@epa/api-client";
import { create } from "zustand";

/**
 * Session côté navigateur : mêmes règles que l'app mobile (access token
 * mémoire + refresh rotatif), tokens persistés en localStorage, refresh
 * transparent sur 401.
 */

const BASE_URL =
  process.env.NEXT_PUBLIC_EPA_API_URL ?? "http://localhost:8781/v1";

const ACCESS_KEY = "epa.accessToken";
const REFRESH_KEY = "epa.refreshToken";

let accessToken: string | null = null;

const storage = {
  get: (key: string) =>
    typeof window === "undefined" ? null : window.localStorage.getItem(key),
  set: (key: string, value: string) => window.localStorage.setItem(key, value),
  del: (key: string) => window.localStorage.removeItem(key),
};

const authAwareFetch: typeof fetch = async (input, init) => {
  const request = input instanceof Request ? input : new Request(input, init);
  const retryRequest = request.clone();
  const response = await fetch(request);
  if (response.status !== 401 || request.url.includes("/auth/")) {
    return response;
  }
  if (!(await tryRefresh())) {
    return response;
  }
  retryRequest.headers.set("Authorization", `Bearer ${accessToken}`);
  return fetch(retryRequest);
};

export const api = createClient(BASE_URL, { fetch: authAwareFetch });
api.use({
  onRequest({ request }) {
    if (accessToken) {
      request.headers.set("Authorization", `Bearer ${accessToken}`);
    }
    return request;
  },
});

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
  role: "user" | "admin";
}

interface SessionState {
  status: "loading" | "signedOut" | "signedIn";
  user: SessionUser | null;
  errorCode: string | null;
  bootstrap: () => Promise<void>;
  register: (email: string, password: string, displayName: string) => Promise<boolean>;
  login: (email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  clearError: () => void;
}

function saveTokens(pair: { accessToken: string; refreshToken: string }) {
  accessToken = pair.accessToken;
  storage.set(ACCESS_KEY, pair.accessToken);
  storage.set(REFRESH_KEY, pair.refreshToken);
}

function clearTokens() {
  accessToken = null;
  storage.del(ACCESS_KEY);
  storage.del(REFRESH_KEY);
}

// Un seul refresh en vol : deux 401 simultanés partageraient sinon le même
// refresh token opaque, et la rotation côté serveur détecterait une réutilisation
// (révocation de toute la session). Les appels concurrents attendent la même
// promesse et réutilisent son résultat.
let refreshInFlight: Promise<boolean> | null = null;

/**
 * Force un rafraîchissement de l'access token (partagé/mutexé). Utile pour les
 * routes à auth optionnelle qui renvoient un résultat anonyme au lieu d'un 401
 * quand le Bearer est expiré : le refresh transparent d'`authAwareFetch` ne s'y
 * déclenche jamais, l'appelant doit le provoquer puis rejouer sa requête.
 */
export function refreshSession(): Promise<boolean> {
  return tryRefresh();
}

function tryRefresh(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = doRefresh().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

async function doRefresh(): Promise<boolean> {
  const refreshToken = storage.get(REFRESH_KEY);
  if (!refreshToken) return false;
  try {
    const res = await api.POST("/auth/refresh", { body: { refreshToken } });
    if (res.error) return false;
    saveTokens(res.data);
    return true;
  } catch {
    return false;
  }
}

export const useSession = create<SessionState>((set) => ({
  status: "loading",
  user: null,
  errorCode: null,

  bootstrap: async () => {
    accessToken = storage.get(ACCESS_KEY);
    if (!accessToken) {
      set({ status: "signedOut", user: null });
      return;
    }
    const me = await api.GET("/me").catch(() => null);
    if (me?.data) {
      set({ status: "signedIn", user: me.data as SessionUser, errorCode: null });
      return;
    }
    clearTokens();
    set({ status: "signedOut", user: null });
  },

  register: async (email, password, displayName) => {
    set({ errorCode: null });
    try {
      const res = await api.POST("/auth/register", {
        body: { email, password, displayName },
      });
      if (res.error) {
        set({ errorCode: res.error.code ?? "unknown" });
        return false;
      }
      saveTokens(res.data);
      return await loadUser(set);
    } catch {
      set({ errorCode: "network" });
      return false;
    }
  },

  login: async (email, password) => {
    set({ errorCode: null });
    try {
      const res = await api.POST("/auth/login", { body: { email, password } });
      if (res.error) {
        set({ errorCode: res.error.code ?? "unknown" });
        return false;
      }
      saveTokens(res.data);
      return await loadUser(set);
    } catch {
      set({ errorCode: "network" });
      return false;
    }
  },

  logout: async () => {
    // Révocation serveur best-effort AVANT le nettoyage local : on tente
    // d'invalider le refresh token opaque côté serveur, mais une panne
    // réseau/serveur ne doit jamais bloquer la déconnexion locale.
    const refreshToken = storage.get(REFRESH_KEY);
    if (refreshToken) {
      try {
        await api.POST("/auth/logout", { body: { refreshToken } });
      } catch {
        // Ignoré : la déconnexion locale reste prioritaire.
      }
    }
    clearTokens();
    set({ status: "signedOut", user: null, errorCode: null });
  },

  // Purge l'erreur (globale au store) : sans ça, une erreur de connexion
  // resterait affichée en passant sur le formulaire d'inscription.
  clearError: () => set({ errorCode: null }),
}));

async function loadUser(
  set: (partial: Partial<SessionState>) => void,
): Promise<boolean> {
  const me = await api.GET("/me").catch(() => null);
  if (!me?.data) {
    set({ errorCode: "unknown" });
    return false;
  }
  set({ status: "signedIn", user: me.data as SessionUser, errorCode: null });
  return true;
}

/**
 * Requête authentifiée hors client openapi-fetch (ex. téléchargement d'un blob
 * GPX) : ajoute le Bearer et bénéficie du refresh transparent sur 401.
 */
export async function fetchWithAuth(path: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  return authAwareFetch(`${BASE_URL}${path}`, { ...init, headers });
}

export async function setTrailSaved(trailId: string, saved: boolean): Promise<boolean> {
  const params = { params: { path: { trailId } } };
  const res = saved
    ? await api.PUT("/me/saved-trails/{trailId}", params)
    : await api.DELETE("/me/saved-trails/{trailId}", params);
  return !res.error;
}

export const ERROR_MESSAGES: Record<string, string> = {
  invalid_credentials: "Email ou mot de passe incorrect.",
  email_taken: "Un compte existe déjà avec cet email.",
  weak_password: "Le mot de passe doit contenir au moins 12 caractères.",
  invalid_email: "Cette adresse email est invalide.",
  network: "Connexion au serveur impossible. Réessayez.",
  unknown: "Une erreur est survenue. Réessayez.",
};
