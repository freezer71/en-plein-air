import { create } from 'zustand';

import { api } from '@/features/auth/session';
import { readApiCache, writeApiCache } from '@/lib/api-cache';

/**
 * Auteurs masqués, en mémoire.
 *
 * Le serveur filtre déjà ces contenus, mais ses réponses ne sont pas les seules
 * sources de l'app : les listes servies du cache disque (hors ligne) ont été
 * enregistrées avant le masquage. Ce store permet de les filtrer côté client,
 * et de faire disparaître un auteur immédiatement sans attendre un rechargement.
 */

const CACHE_KEY = 'blocked-authors';

interface BlockedAuthorsState {
  ids: string[];
  /** Recharge depuis l'API, avec repli sur le cache disque hors ligne. */
  hydrate: () => Promise<void>;
  block: (ownerId: string) => void;
  unblock: (ownerId: string) => void;
  /** À la déconnexion : le masquage est propre à un compte. */
  clear: () => void;
}

export const useBlockedAuthorsStore = create<BlockedAuthorsState>((set, get) => ({
  ids: [],

  hydrate: async () => {
    const cached = readApiCache(CACHE_KEY);
    if (cached) set({ ids: cached.data as string[] });
    try {
      const res = await api.GET('/me/blocked-authors');
      if (!res.data) return;
      const ids = res.data.authors.map((a) => a.ownerId);
      set({ ids });
      writeApiCache(CACHE_KEY, ids);
    } catch {
      // Hors ligne : le cache lu ci-dessus fait foi.
    }
  },

  block: (ownerId) => {
    if (get().ids.includes(ownerId)) return;
    const ids = [...get().ids, ownerId];
    set({ ids });
    writeApiCache(CACHE_KEY, ids);
  },

  unblock: (ownerId) => {
    const ids = get().ids.filter((id) => id !== ownerId);
    set({ ids });
    writeApiCache(CACHE_KEY, ids);
  },

  clear: () => {
    set({ ids: [] });
    writeApiCache(CACHE_KEY, []);
  },
}));

/** Identifiants masqués — à utiliser comme dépendance de filtrage. */
export function useBlockedAuthorIds(): string[] {
  return useBlockedAuthorsStore((s) => s.ids);
}

/** Écarte d'une liste les contenus des auteurs masqués. */
export function withoutBlockedAuthors<T extends { ownerId?: string }>(
  items: T[],
  blockedIds: string[],
): T[] {
  if (blockedIds.length === 0) return items;
  return items.filter((item) => !item.ownerId || !blockedIds.includes(item.ownerId));
}
