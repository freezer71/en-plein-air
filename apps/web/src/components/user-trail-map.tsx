"use client";

import type { BivouacSpot, TrailPoi } from "@epa/api-client";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";

interface Props {
  /** Géométrie GeoJSON MultiLineString du tracé (WGS84). */
  geometry: GeoJSON.MultiLineString;
  /** Emplacements de bivouac suggérés (calculés à l'import). */
  spots: BivouacSpot[];
  /** POI OSM proches du tracé : points d'eau, aires de bivouac. */
  pois: TrailPoi[];
}

const OPENFREEMAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";

/**
 * Carte d'une trace importée : tracé rouge, spots bivouac suggérés (⛺ vert) et
 * POI eau/camp (💧 / 🏕️). Version allégée de TrailPoiMap, sans les checkpoints
 * (une trace importée est déjà personnelle).
 */
export function UserTrailMap({ geometry, spots, pois }: Props) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = container.current;
    if (!el) return;

    // Création différée d'un tick : cf. TrailMap (Strict Mode + WebGL).
    let map: maplibregl.Map | null = null;
    const deferred = setTimeout(() => {
      map = createMap(el, geometry, spots, pois);
    }, 0);

    return () => {
      clearTimeout(deferred);
      map?.remove();
    };
  }, [geometry, spots, pois]);

  return (
    <div
      ref={container}
      className="h-80 w-full overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800"
    />
  );
}

function marker(
  emoji: string,
  title: string,
  bg: string,
  border: string,
): HTMLElement {
  const el = document.createElement("div");
  el.textContent = emoji;
  el.title = title;
  el.style.display = "flex";
  el.style.alignItems = "center";
  el.style.justifyContent = "center";
  el.style.width = "26px";
  el.style.height = "26px";
  el.style.borderRadius = "50%";
  el.style.background = bg;
  el.style.border = `2px solid ${border}`;
  el.style.fontSize = "13px";
  el.style.lineHeight = "1";
  el.style.cursor = "default";
  return el;
}

function createMap(
  el: HTMLDivElement,
  geometry: GeoJSON.MultiLineString,
  spots: BivouacSpot[],
  pois: TrailPoi[],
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

    for (const s of spots) {
      new maplibregl.Marker({
        element: marker("⛺", "Bivouac suggéré", "#2e7d46", "#ffffff"),
      })
        .setLngLat([s.lng, s.lat])
        .addTo(map);
    }
    for (const p of pois) {
      let el: HTMLElement;
      if (p.kind === "camp") {
        el = marker("🏕️", p.name ?? "Aire de bivouac", "#b26a00", "#ffffff");
      } else if (p.potable === true) {
        el = marker("💧", p.name ?? "Eau potable", "#208AEF", "#ffffff");
      } else {
        // Source sans garantie de potabilité : contour bleu, fond clair.
        el = marker("💧", p.name ?? "Source — eau à traiter", "#f6f3ea", "#208AEF");
      }
      new maplibregl.Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(map);
    }
  });

  return map;
}
