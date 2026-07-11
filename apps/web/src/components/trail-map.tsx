"use client";

import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";

interface Props {
  /** Géométrie GeoJSON MultiLineString du tracé (WGS84). */
  geometry: GeoJSON.MultiLineString;
}

const OPENFREEMAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";

export function TrailMap({ geometry }: Props) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = container.current;
    if (!el) return;

    // Création différée d'un tick : en dev, le Strict Mode de React monte,
    // démonte puis remonte immédiatement le composant — créer/détruire une
    // vraie carte WebGL dans cet aller-retour la laisse dans un état zombie.
    let map: maplibregl.Map | null = null;
    const deferred = setTimeout(() => {
      map = createMap(el, geometry);
    }, 0);

    return () => {
      clearTimeout(deferred);
      map?.remove();
    };
  }, [geometry]);

  return (
    <div
      ref={container}
      className="h-80 w-full overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800"
    />
  );
}

function createMap(
  el: HTMLDivElement,
  geometry: GeoJSON.MultiLineString,
): maplibregl.Map {
  const coords = geometry.coordinates.flat();
  const bounds = coords.reduce(
    (b, c) => b.extend(c as [number, number]),
    new maplibregl.LngLatBounds(
      coords[0] as [number, number],
      coords[0] as [number, number],
    ),
  );

  const map = new maplibregl.Map({
    container: el,
    style: OPENFREEMAP_STYLE,
    bounds,
    fitBoundsOptions: { padding: 40 },
    attributionControl: { compact: true },
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }));

  map.on("load", () => {
    map.addSource("trail", {
      type: "geojson",
      data: { type: "Feature", properties: {}, geometry },
    });
    map.addLayer({
      id: "trail-casing",
      type: "line",
      source: "trail",
      paint: { "line-color": "#ffffff", "line-width": 7, "line-opacity": 0.9 },
      layout: { "line-cap": "round", "line-join": "round" },
    });
    map.addLayer({
      id: "trail-line",
      type: "line",
      source: "trail",
      paint: { "line-color": "#D0342C", "line-width": 4 },
      layout: { "line-cap": "round", "line-join": "round" },
    });
  });

  return map;
}
