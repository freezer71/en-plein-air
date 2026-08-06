"use client";

import type * as GeoJSON from "geojson";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";

import { iconSvgMarkup } from "@epa/core";

import { EFFORT_LEVELS } from "@/components/effort-badge";
import type { TrailCardData } from "@/components/trail-card";
import { initialMapStyleUrl, MapStyleToggle, trailLineColor } from "@/lib/map-styles";
import { TrailsBBoxLayer, type BBoxTrail } from "@/lib/trails-bbox-layer";
import { ZonesToggle } from "@/lib/zones-layer";

export interface MapTrail extends TrailCardData {
  startLat?: number;
  startLng?: number;
}

const API_URL =
  process.env.NEXT_PUBLIC_EPA_API_URL ?? "http://localhost:8781/v1";

/**
 * Carte du catalogue façon Airbnb : marqueurs-pilules (kilométrage, couleur
 * = difficulté) au départ de chaque sentier ; le tracé n'est chargé et
 * affiché qu'au clic, avec une infobulle liant vers la fiche.
 */
export function CatalogueMap({ trails }: { trails: MapTrail[] }) {
  const container = useRef<HTMLDivElement>(null);
  const trailsRef = useRef(trails);
  trailsRef.current = trails;

  useEffect(() => {
    const el = container.current;
    if (!el) return;

    let map: maplibregl.Map | null = null;
    let markers: maplibregl.Marker[] = [];

    // Création différée d'un tick (double montage du Strict Mode en dev).
    const deferred = setTimeout(() => {
      map = createMap(el, trailsRef.current);
      markers = map.__epaMarkers ?? [];
    }, 0);

    return () => {
      clearTimeout(deferred);
      markers.forEach((m) => m.remove());
      map?.remove();
    };
  }, [trails]);

  return (
    <div
      ref={container}
      className="h-full min-h-[480px] w-full overflow-hidden rounded-2xl border border-contour"
    />
  );
}

declare module "maplibre-gl" {
  interface Map {
    __epaMarkers?: maplibregl.Marker[];
  }
}

function createMap(el: HTMLDivElement, trails: MapTrail[]): maplibregl.Map {
  const withStart = trails.filter(
    (t) => t.startLat != null && t.startLng != null,
  );

  const map = new maplibregl.Map({
    container: el,
    style: initialMapStyleUrl(),
    center: [6.8694, 45.9237],
    zoom: 10.5,
    // L'attribution est portée par MapStyleToggle (attribution IGN incluse).
    attributionControl: false,
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }));
  map.addControl(new MapStyleToggle());

  const popup = new maplibregl.Popup({ offset: 14, closeButton: false });

  // Avant le "style.load" ci-dessous : les polygones zones restent sous le
  // tracé sélectionné à chaque bascule de fond.
  map.addControl(new ZonesToggle());

  // Couche « sentiers de la vue » : peuple la carte au fil des déplacements,
  // sous les pilules de la page courante (dédup par id).
  map.addControl(
    new TrailsBBoxLayer({
      excludeIds: new Set(withStart.map((t) => t.id)),
      onPick: (t) => {
        void selectTrail(map, popup, t as MapTrail);
      },
    }),
  );

  if (withStart.length > 0) {
    const bounds = withStart.reduce(
      (b, t) => b.extend([t.startLng!, t.startLat!]),
      new maplibregl.LngLatBounds(
        [withStart[0].startLng!, withStart[0].startLat!],
        [withStart[0].startLng!, withStart[0].startLat!],
      ),
    );
    map.fitBounds(bounds, { padding: 60, maxZoom: 12, animate: false });
  }

  // "style.load" refire à chaque bascule de fond : la couche de sélection
  // est recréée (le tracé affiché est perdu, un clic le recharge).
  map.on("style.load", () => {
    map.addSource("selected", {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
    map.addLayer({
      id: "selected-casing",
      type: "line",
      source: "selected",
      /* fixe : casing blanc pour le contraste sur le fond de carte */
      paint: { "line-color": "#ffffff", "line-width": 7, "line-opacity": 0.9 },
      layout: { "line-cap": "round", "line-join": "round" },
    });
    map.addLayer({
      id: "selected-line",
      type: "line",
      source: "selected",
      // Ré-évalué à chaque "style.load" → suit le thème courant.
      paint: { "line-color": trailLineColor(), "line-width": 4 },
      layout: { "line-cap": "round", "line-join": "round" },
    });
  });

  map.__epaMarkers = withStart.map((trail) => {
    const pill = document.createElement("button");
    pill.type = "button";
    pill.textContent = `${(trail.lengthM / 1000).toFixed(1).replace(".", ",")} km`;
    pill.setAttribute("data-testid", `map-pill-${trail.slug}`);
    pill.style.cssText = [
      `background:${EFFORT_LEVELS[trail.effortLevel ?? 3]?.bg ?? "#b26a00"}`,
      "color:#fff",
      "font:700 12px var(--font-archivo), sans-serif",
      "padding:4px 10px",
      "border-radius:999px",
      "border:1.5px solid #fff",
      "box-shadow:0 1px 4px rgb(0 0 0 / .35)",
      "cursor:pointer",
      "white-space:nowrap",
    ].join(";");

    pill.addEventListener("click", () => {
      void selectTrail(map, popup, trail);
    });

    return new maplibregl.Marker({ element: pill })
      .setLngLat([trail.startLng!, trail.startLat!])
      .addTo(map);
  });

  return map;
}

async function selectTrail(
  map: maplibregl.Map,
  popup: maplibregl.Popup,
  trail: MapTrail,
) {
  const stats = [
    `${(trail.lengthM / 1000).toFixed(1)} km`,
    trail.ascentM != null ? `+${trail.ascentM} m` : null,
    trail.effortLevel != null ? `effort ${trail.effortLevel}/5` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  popup
    .setLngLat([trail.startLng!, trail.startLat!])
    .setHTML(
      `<div style="font-family:var(--font-archivo),sans-serif;min-width:180px">
         <strong style="font-size:14px">${escapeHTML(trail.name)}</strong>
         <div style="color:var(--ink-soft);font-size:12px;margin-top:2px">${stats}</div>
         <a href="/sentiers/${trail.slug}"
            style="display:inline-flex;align-items:center;gap:4px;margin-top:8px;font-size:12px;font-weight:600;color:var(--blaze)">
           Voir la fiche${iconSvgMarkup("fleche-droite", { size: 12, color: "var(--blaze)" })}
         </a>
       </div>`,
    )
    .addTo(map);

  // Tracé chargé au clic uniquement.
  try {
    const res = await fetch(`${API_URL}/trails/${trail.slug}`);
    if (!res.ok) return;
    const detail = (await res.json()) as { geometry: GeoJSON.Geometry };
    const source = map.getSource("selected") as maplibregl.GeoJSONSource | undefined;
    source?.setData({
      type: "Feature",
      properties: {},
      geometry: detail.geometry,
    });
  } catch {
    // Tracé indisponible : l'infobulle reste utile seule.
  }
}

function escapeHTML(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
