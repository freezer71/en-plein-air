"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";

import type { MapTrail } from "@/components/catalogue-map";

// maplibre-gl (~280 Ko de JS) + tuiles, sprite et glyphes (~1,5 Mo) : chargés
// seulement quand la carte est affichée, pas sur mobile où elle est masquée.
const CatalogueMap = dynamic(
  () => import("@/components/catalogue-map").then((m) => m.CatalogueMap),
  { ssr: false },
);

/** Même seuil que la classe `lg:` qui affiche la colonne carte. */
const DESKTOP_QUERY = "(min-width: 1024px)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function CatalogueMapLazy({ trails }: { trails: MapTrail[] }) {
  const isDesktop = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false,
  );
  return isDesktop ? <CatalogueMap trails={trails} /> : null;
}
