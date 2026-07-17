import { useEffect, useRef, useState } from 'react';

import { fetchGeocode, type Place } from '@/features/geocode/api';
import { fetchTrails, type TrailSummary } from '@/features/trails/api';

const DEBOUNCE_MS = 300;
const MIN_QUERY_LENGTH = 2;
const SECTION_LIMIT = 5;

export interface SearchSuggestionsResult {
  places: Place[];
  trails: TrailSummary[];
  loading: boolean;
  /** Les deux sources ont échoué (une section vide s'omet sans erreur). */
  error: boolean;
}

/**
 * Suggestions de la recherche unifiée : lieux (géocodage IGN) et sentiers
 * (correspondance par nom, sans centre) interrogés en parallèle, débouncés.
 */
export function useSearchSuggestions(q: string): SearchSuggestionsResult {
  const [places, setPlaces] = useState<Place[]>([]);
  const [trails, setTrails] = useState<TrailSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const requestRef = useRef(0);

  const trimmed = q.trim();

  useEffect(() => {
    const requestId = ++requestRef.current;
    if (trimmed.length < MIN_QUERY_LENGTH) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPlaces([]);
      setTrails([]);
      setLoading(false);
      setError(false);
      return;
    }
    setLoading(true);
    setError(false);

    const timer = setTimeout(() => {
      void Promise.allSettled([
        fetchGeocode(trimmed, SECTION_LIMIT),
        fetchTrails({ q: trimmed, noNear: true }, SECTION_LIMIT).then(
          (res) => res.data?.trails ?? null,
        ),
      ]).then(([placesResult, trailsResult]) => {
        if (requestRef.current !== requestId) return;
        const nextPlaces =
          placesResult.status === 'fulfilled' ? placesResult.value : null;
        const nextTrails =
          trailsResult.status === 'fulfilled' ? trailsResult.value : null;
        setPlaces(dedupePlaces(nextPlaces ?? []));
        setTrails(nextTrails ?? []);
        setError(nextPlaces === null && nextTrails === null);
        setLoading(false);
      });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [trimmed]);

  return { places, trails, loading, error };
}

/**
 * Le géocodage IGN renvoie souvent la même commune sous plusieurs types
 * (commune, toponyme…) : on ne garde que la première occurrence de chaque
 * couple libellé + contexte.
 */
function dedupePlaces(places: Place[]): Place[] {
  const seen = new Set<string>();
  return places.filter((place) => {
    const key = `${place.label}|${place.context ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
