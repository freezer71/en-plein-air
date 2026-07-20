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
 * `reload()` est non destructeur : il revalide en arrière-plan (stale-while-
 * revalidate) sans blanchir la donnée déjà affichée.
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

  // Reset d'identité : on ne blanchit la donnée (ni `stale`/`storedAt`) que
  // lorsque l'identité de la ressource change (`id`/`slug`/`enabled`…), pour ne
  // jamais exposer la donnée d'une autre entité si le chargement suivant échoue
  // sans cache. Un simple `reload()` ne relance pas cet effet.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setData(null);
    setStale(false);
    setStoredAt(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  // Fetch (re)lancé sur changement d'identité ou via `reload()` : revalide sans
  // blanchir la donnée déjà affichée (stale-while-revalidate), seul `loading` cycle.
  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError(false);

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
