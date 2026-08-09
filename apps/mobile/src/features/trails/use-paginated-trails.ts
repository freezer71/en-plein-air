import { coarseLatLng } from '@epa/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { readApiCache, writeApiCache } from '@/lib/api-cache';
import {
  useBlockedAuthorIds,
  withoutBlockedAuthors,
} from '@/features/moderation/blocked-authors';
import {
  DEFAULT_NEAR,
  fetchTrails,
  type TrailQuery,
  type TrailSummary,
} from '@/features/trails/api';

export interface PaginatedTrails {
  /** Pages accumulées (la carte n'affiche que la première : items.slice). */
  items: TrailSummary[];
  /** Page 0 en cours (nouvelle recherche). */
  loading: boolean;
  /** Page suivante en cours. */
  loadingMore: boolean;
  /** Échec de la page 0 sans repli cache. */
  error: boolean;
  /** Échec d'une page suivante (les items déjà chargés sont conservés). */
  loadMoreError: boolean;
  hasMore: boolean;
  /** Page 0 servie du cache disque (hors ligne) — pagination désactivée. */
  stale: boolean;
  loadMore: () => void;
  /** Relance la page qui a échoué (loadMore reste inerte après un échec). */
  retryMore: () => void;
  reload: () => void;
}

/**
 * Recherche de sentiers paginée : la page 0 se recharge à chaque changement
 * de critères (pan de carte compris), `loadMore` accumule les suivantes pour
 * le scroll infini de la liste. Repli hors-ligne sur la page 0 uniquement,
 * même contrat que useLoadable.
 */
export function usePaginatedTrails(query: TrailQuery, pageSize = 50): PaginatedTrails {
  const [items, setItems] = useState<TrailSummary[]>([]);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [stale, setStale] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [tick, setTick] = useState(0);

  // Génération de requête : toute réponse d'une génération périmée (critères
  // changés entre-temps) est ignorée, page 0 comme pages suivantes.
  const requestRef = useRef(0);
  // Dernière query rendue, pour loadMore (déclenché par événement, donc
  // toujours après la synchronisation d'effet).
  const queryRef = useRef(query);
  useEffect(() => {
    queryRef.current = query;
  });

  // Même arrondi que le paramètre réellement transmis (cf. fetchTrails) : la
  // clé suit ce qui part sur le réseau, un micro-pan ne relance donc plus la
  // page 0 pour une requête identique.
  const near = coarseLatLng(query.near ?? DEFAULT_NEAR);
  // Rayon arrondi au km : un micro-pan qui ne change que de quelques mètres
  // la diagonale du viewport ne doit pas relancer la recherche à lui seul.
  const radiusKm = query.radiusM != null ? Math.max(1, Math.round(query.radiusM / 1000)) : null;
  // Tranches numériques + boucle : incluses dans queryKey (relance la page 0)
  // ET cacheKey (sinon le cache disque mélange les résultats de filtres
  // différents — piège documenté dans le brief de cette tâche).
  const rangesKey = [
    query.lengthMin ?? '',
    query.lengthMax ?? '',
    query.durationMin ?? '',
    query.durationMax ?? '',
    query.ascentMin ?? '',
    query.ascentMax ?? '',
    query.loop ? '1' : '',
  ].join(',');
  const queryKey = [
    near.lat,
    near.lng,
    radiusKm,
    query.q ?? '',
    query.efforts?.join(',') ?? '',
    rangesKey,
  ].join('|');
  const cacheKey = `trails:${near.lat.toFixed(2)},${near.lng.toFixed(2)}:r${radiusKm ?? ''}:${query.q ?? ''}:${query.efforts?.join(',') ?? ''}:${rangesKey}`;

  useEffect(() => {
    const requestId = ++requestRef.current;
    // Réinitialisation synchrone assumée : une nouvelle recherche démarre.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError(false);
    setLoadingMore(false);
    setLoadMoreError(false);

    const fallbackToCache = () => {
      const entry = readApiCache(cacheKey);
      if (entry) {
        setItems(entry.data as TrailSummary[]);
        setStale(true);
        // Hors ligne : pas de page suivante à charger.
        setNextOffset(null);
      } else {
        setItems([]);
        setNextOffset(null);
        setError(true);
      }
    };

    fetchTrails(query, pageSize, 0)
      .then((res) => {
        if (requestRef.current !== requestId) return;
        if (res.data) {
          setItems(res.data.trails);
          setNextOffset(res.data.nextOffset ?? null);
          setStale(false);
          writeApiCache(cacheKey, res.data.trails);
        } else {
          fallbackToCache();
        }
      })
      .catch(() => {
        if (requestRef.current === requestId) fallbackToCache();
      })
      .finally(() => {
        if (requestRef.current === requestId) setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey, pageSize, tick]);

  const fetchMore = useCallback(
    (offset: number) => {
      const requestId = requestRef.current;
      setLoadingMore(true);
      setLoadMoreError(false);
      fetchTrails(queryRef.current, pageSize, offset)
        .then((res) => {
          if (requestRef.current !== requestId) return;
          if (!res.data) {
            setLoadMoreError(true);
            return;
          }
          const page = res.data.trails;
          setItems((prev) => {
            // Dédup par id : le tri serveur est stable mais les données
            // peuvent bouger entre deux pages (imports concurrents).
            const seen = new Set(prev.map((t) => t.id));
            return [...prev, ...page.filter((t) => !seen.has(t.id))];
          });
          setNextOffset(res.data.nextOffset ?? null);
        })
        .catch(() => {
          if (requestRef.current === requestId) setLoadMoreError(true);
        })
        .finally(() => {
          if (requestRef.current === requestId) setLoadingMore(false);
        });
    },
    [pageSize],
  );

  const loadMore = useCallback(() => {
    // Après un échec, on attend un retry explicite : sinon le scroll
    // relancerait la même requête en boucle.
    if (loading || loadingMore || stale || loadMoreError || nextOffset == null) return;
    fetchMore(nextOffset);
  }, [loading, loadingMore, stale, loadMoreError, nextOffset, fetchMore]);

  const retryMore = useCallback(() => {
    if (loading || loadingMore || nextOffset == null) return;
    fetchMore(nextOffset);
  }, [loading, loadingMore, nextOffset, fetchMore]);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  // Filtre client des auteurs masqués : le serveur les écarte déjà de ses
  // réponses, mais pas des pages servies du cache disque (hors ligne), ni de
  // celles déjà affichées au moment du masquage.
  const blockedIds = useBlockedAuthorIds();
  const visibleItems = useMemo(
    () => withoutBlockedAuthors(items, blockedIds),
    [items, blockedIds],
  );

  return {
    items: visibleItems,
    loading,
    loadingMore,
    error,
    loadMoreError,
    hasMore: nextOffset != null,
    stale,
    loadMore,
    retryMore,
    reload,
  };
}
