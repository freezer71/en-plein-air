"use client";

import { useEffect, useState } from "react";

/**
 * Retarde la propagation d'une valeur : une saisie rapide ne déclenche qu'une
 * requête, à la fin de la frappe. Même fenêtre que la recherche du catalogue.
 */
export function useDebouncedValue<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const handle = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(handle);
  }, [value, delay]);

  return debounced;
}
