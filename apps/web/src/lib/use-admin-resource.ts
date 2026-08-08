"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type ResourceState = "loading" | "ready" | "error";

/**
 * Chargement d'une ressource d'administration : un objet unique ou une page de
 * liste, selon ce que renvoie `load`.
 *
 * `load` doit être mémoïsé par l'appelant (useCallback) : il porte les filtres
 * courants et son identité est la dépendance de rechargement. Il renvoie null
 * en cas d'échec.
 *
 * Garde anti-course : un compteur monotone ignore toute réponse qui n'est pas
 * celle de la dernière requête armée. Sans elle, taper vite dans la recherche
 * ou enchaîner les pages peut faire gagner une réponse périmée.
 *
 * Les données précédentes sont conservées pendant un rechargement : la liste
 * ne clignote pas entre deux pages.
 */
export function useAdminResource<T>(load: () => Promise<T | null>) {
  const [data, setData] = useState<T | null>(null);
  const [state, setState] = useState<ResourceState>("loading");
  const [tick, setTick] = useState(0);
  const latest = useRef(0);

  useEffect(() => {
    const id = ++latest.current;
    setState("loading");
    void load()
      .then((result) => {
        if (latest.current !== id) return; // réponse périmée
        if (result === null) {
          setState("error");
          return;
        }
        setData(result);
        setState("ready");
      })
      .catch(() => {
        if (latest.current === id) setState("error");
      });
  }, [load, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);

  return { data, state, reload };
}
