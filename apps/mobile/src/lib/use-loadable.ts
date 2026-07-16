import { useCallback, useEffect, useState } from 'react';

import { readApiCache, writeApiCache } from '@/lib/api-cache';

export interface Loadable<T> {
  data: T | null;
  loading: boolean;
  error: boolean;
  /** Donnée servie depuis le cache disque (réseau indisponible). */
  stale: boolean;
  /** Horodatage d'enregistrement de la donnée en cache (si stale). */
  storedAt: number | null;
  reload: () => void;
}

/**
 * Chargement API avec repli hors-ligne : quand `cacheKey` est fourni, toute
 * réponse est écrite sur disque et resservie (marquée `stale`) si le réseau
 * manque — les données consultées restent accessibles en pleine montagne.
 */
export function useLoadable<T>(
  load: () => Promise<T | null>,
  deps: unknown[],
  cacheKey?: string,
): Loadable<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [stale, setStale] = useState(false);
  const [storedAt, setStoredAt] = useState<number | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    // Réinitialisation synchrone assumée : un nouveau chargement démarre.
    // On repart d'un état vierge pour ne jamais exposer la donnée (ni le
    // `stale`/`storedAt`) d'une autre entité si ce chargement échoue sans cache.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError(false);
    setData(null);
    setStale(false);
    setStoredAt(null);

    const fallbackToCache = (): boolean => {
      if (!cacheKey) return false;
      const entry = readApiCache(cacheKey);
      if (!entry) return false;
      setData(entry.data as T);
      setStale(true);
      setStoredAt(entry.storedAt);
      setError(false);
      return true;
    };

    load()
      .then((d) => {
        if (cancelled) return;
        if (d !== null) {
          setData(d);
          setStale(false);
          setStoredAt(null);
          if (cacheKey) writeApiCache(cacheKey, d);
        } else if (!fallbackToCache()) {
          setData(null);
          setError(true);
        }
      })
      .catch(() => {
        if (!cancelled && !fallbackToCache()) setError(true);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, loading, error, stale, storedAt, reload };
}
