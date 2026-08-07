"use client";

import type * as GeoJSON from "geojson";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

import { haversineDistance, iconSvgMarkup } from "@epa/core";

import { EFFORT_LEVELS } from "@/components/effort-badge";
import type { TrailCardData } from "@/components/trail-card";
import { initialMapStyleUrl, MapStyleToggle, trailLineColor } from "@/lib/map-styles";
import { TrailsBBoxLayer } from "@/lib/trails-bbox-layer";
import { ZonesToggle } from "@/lib/zones-layer";

export interface MapTrail extends TrailCardData {
  startLat?: number;
  startLng?: number;
}

const API_URL =
  process.env.NEXT_PUBLIC_EPA_API_URL ?? "http://localhost:8781/v1";

/** Attente après le dernier geste avant d'écrire l'URL (la liste suit). */
const MOVEEND_DEBOUNCE_MS = 600;

/** Bornes du rayon envoyé à l'API (mêmes clamps que le serveur). */
const RADIUS_MIN_M = 1_000;
const RADIUS_MAX_M = 100_000;

/**
 * Carte du catalogue façon Airbnb : marqueurs-pilules (kilométrage, couleur
 * = difficulté) au départ de chaque sentier ; le tracé n'est chargé et
 * affiché qu'au clic, avec une infobulle liant vers la fiche.
 *
 * La carte est créée UNE SEULE FOIS (effet []) ; les changements de `trails`
 * sont appliqués impérativement à l'instance existante (effet [trails]).
 * POURQUOI : la synchronisation carte→liste écrit l'URL au `moveend` ; si la
 * carte était recréée à chaque nouvelle réponse SSR, chaque recréation
 * referait un fitBounds → moveend → écriture d'URL → navigation SSR →
 * nouvelles props `trails` → recréation… boucle infinie. Ici une réponse SSR
 * ne touche que les données, jamais la caméra (fitBounds au premier lot
 * seulement).
 *
 * Sync carte→liste : au `moveend` d'un geste utilisateur (e.originalEvent
 * présent), débounce 600 ms puis écriture de `near` (centre) + `radius`
 * (demi-diagonale de la vue, clampée) dans l'URL — la liste SSR suit. La
 * garde `lastAppliedNear` rend la boucle de rechargement impossible : un
 * `near` que la carte vient d'écrire (ou vient d'appliquer via `easeTo`)
 * n'est jamais ré-appliqué ni ré-écrit.
 */
export function CatalogueMap({ trails }: { trails: MapTrail[] }) {
  const container = useRef<HTMLDivElement>(null);
  const trailsRef = useRef(trails);
  trailsRef.current = trails;

  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Lecture toujours fraîche des params : le callback débouncé capturerait
  // sinon les searchParams du rendu où il a été armé — une écriture pendant la
  // fenêtre repartirait d'une URL périmée (même piège que trail-filters.tsx).
  const paramsRef = useRef(searchParams);
  paramsRef.current = searchParams;

  const mapRef = useRef<maplibregl.Map | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const layerRef = useRef<TrailsBBoxLayer | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  // Premier fitBounds effectué ? Après lui, la caméra appartient à
  // l'utilisateur : plus aucun recadrage automatique.
  const initialFitDone = useRef(false);
  // Dernier couple near/radius dont la carte est déjà à jour (écrit par elle
  // ou appliqué par easeTo). Initialisé au near de l'URL au montage : un
  // chargement direct de /sentiers?near=… ne déclenche pas de recentrage.
  const lastAppliedNear = useRef<{ near: string; radius: string | null } | null>(
    searchParams.get("near")
      ? { near: searchParams.get("near")!, radius: searchParams.get("radius") }
      : null,
  );
  const moveDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Génération de la liste affichée : incrémentée à chaque applyTrails pour
  // invalider les fetchs de tracé encore en vol (voir selectTrail).
  const selectionGeneration = useRef(0);

  /**
   * Écrit la vue courante dans l'URL : near = centre, radius = demi-diagonale
   * de la vue (clampée aux bornes serveur). `lieu` et `page` sont purgés
   * (la zone n'est plus un lieu nommé, et tout changement repart en page 1) ;
   * les autres params sont conservés.
   */
  const syncUrlToView = (map: maplibregl.Map) => {
    const center = map.getCenter().wrap();
    const bounds = map.getBounds();
    const halfDiagonal =
      haversineDistance(
        { lat: bounds.getSouth(), lng: bounds.getWest() },
        { lat: bounds.getNorth(), lng: bounds.getEast() },
      ) / 2;
    const radius = String(
      Math.round(Math.min(RADIUS_MAX_M, Math.max(RADIUS_MIN_M, halfDiagonal))),
    );
    const near = `${center.lat.toFixed(5)},${center.lng.toFixed(5)}`;

    // Garde d'idempotence : vue déjà reflétée dans l'URL → no-op.
    const last = lastAppliedNear.current;
    if (last && last.near === near && last.radius === radius) return;
    lastAppliedNear.current = { near, radius };

    const next = new URLSearchParams(paramsRef.current.toString());
    next.set("near", near);
    next.set("radius", radius);
    next.delete("lieu");
    next.delete("page");
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  /** Applique impérativement une page de sentiers à la carte existante. */
  const applyTrails = (next: MapTrail[]) => {
    const map = mapRef.current;
    const popup = popupRef.current;
    if (!map || !popup) return;

    // Invalide les fetchs de tracé lancés pour la liste précédente : leur
    // setData tardif redessinerait un tracé fantôme après le nettoyage.
    selectionGeneration.current += 1;

    // Parité avec l'ancien comportement (carte recréée) : la sélection en
    // cours ne survit pas à un changement de page de résultats.
    popup.remove();
    const selected = map.getSource("selected") as
      | maplibregl.GeoJSONSource
      | undefined;
    selected?.setData({ type: "FeatureCollection", features: [] });

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = buildMarkers(map, popup, next, selectionGeneration);

    // Les sentiers en pilule sortent de la couche d'emprise (dédup par id).
    layerRef.current?.setExcludeIds(new Set(next.map((t) => t.id)));

    if (!initialFitDone.current && fitToTrails(map, next)) {
      initialFitDone.current = true;
    }
  };

  // Effet 1 — création de la carte, une seule fois (voir le POURQUOI en tête
  // de composant : recréer ici sur `trails` relancerait la boucle SSR).
  useEffect(() => {
    const el = container.current;
    if (!el) return;

    // Création différée d'un tick (double montage du Strict Mode en dev).
    const deferred = setTimeout(() => {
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

      // Couche « sentiers de la vue » : peuple la carte au fil des
      // déplacements, sous les pilules de la page courante. La liste
      // d'exclusion (dédup par id) est alimentée par applyTrails.
      const layer = new TrailsBBoxLayer({
        excludeIds: new Set<string>(),
        onPick: (t) => {
          void selectTrail(map, popup, t as MapTrail, selectionGeneration);
        },
      });
      map.addControl(layer);

      // Sync carte→liste : seuls les gestes utilisateur portent un
      // originalEvent — les mouvements programmatiques (fitBounds initial,
      // easeTo de recentrage) ne réécrivent jamais l'URL.
      map.on("moveend", (e) => {
        if (!e.originalEvent) return;
        // Dès le premier geste, la caméra appartient à l'utilisateur : plus
        // aucun recadrage automatique, même si le fitBounds initial n'a pas
        // encore eu de lot géolocalisé à cadrer.
        initialFitDone.current = true;
        if (moveDebounce.current) clearTimeout(moveDebounce.current);
        moveDebounce.current = setTimeout(() => {
          syncUrlToView(map);
        }, MOVEEND_DEBOUNCE_MS);
      });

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

      mapRef.current = map;
      popupRef.current = popup;
      layerRef.current = layer;

      // La création étant différée, l'effet [trails] a pu passer avant elle
      // (et n'a alors rien fait) : applique la page courante maintenant.
      applyTrails(trailsRef.current);
    }, 0);

    return () => {
      clearTimeout(deferred);
      if (moveDebounce.current) clearTimeout(moveDebounce.current);
      moveDebounce.current = null;
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
      popupRef.current = null;
      layerRef.current = null;
      initialFitDone.current = false;
    };
  }, []);

  // Effet 2 — mise à jour impérative quand la page de résultats change.
  // Si la carte n'existe pas encore (création différée), applyTrails ne fait
  // rien : la callback de création appliquera trailsRef.current à la fin.
  useEffect(() => {
    applyTrails(trails);
  }, [trails]);

  // Effet 3 — recentrage externe : un near que la carte n'a PAS écrit (lieu
  // choisi dans la recherche, « autour de moi ») recentre la caméra. Le near
  // écrit par syncUrlToView est déjà mémorisé → aucun mouvement en retour.
  const nearParam = searchParams.get("near");
  useEffect(() => {
    if (!nearParam) {
      // near retiré par les filtres : lever la garde pour que le prochain
      // geste réécrive l'URL même à vue identique.
      lastAppliedNear.current = null;
      return;
    }
    if (nearParam === lastAppliedNear.current?.near) return;

    const [latRaw, lngRaw] = nearParam.split(",");
    const lat = Number.parseFloat(latRaw ?? "");
    const lng = Number.parseFloat(lngRaw ?? "");
    const map = mapRef.current;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !map) return;

    lastAppliedNear.current = {
      near: nearParam,
      radius: paramsRef.current.get("radius"),
    };
    // La caméra est désormais positionnée : le prochain lot de sentiers ne
    // doit pas la voler avec un fitBounds.
    initialFitDone.current = true;
    map.easeTo({ center: [lng, lat], zoom: 11 });
  }, [nearParam]);

  return (
    <div
      ref={container}
      className="h-full min-h-[480px] w-full overflow-hidden rounded-2xl border border-contour"
    />
  );
}

/**
 * Construit les marqueurs-pilules DOM des sentiers géolocalisés et les
 * ajoute à la carte. L'appelant retire les marqueurs précédents et garde la
 * liste retournée pour le prochain remplacement.
 */
function buildMarkers(
  map: maplibregl.Map,
  popup: maplibregl.Popup,
  trails: MapTrail[],
  generation: { readonly current: number },
): maplibregl.Marker[] {
  return trails
    .filter((t) => t.startLat != null && t.startLng != null)
    .map((trail) => {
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
        void selectTrail(map, popup, trail, generation);
      });

      return new maplibregl.Marker({ element: pill })
        .setLngLat([trail.startLng!, trail.startLat!])
        .addTo(map);
    });
}

/**
 * Cadre la carte sur les départs de sentiers ; renvoie false si aucun
 * sentier géolocalisé (le premier lot utile fera le cadrage).
 */
function fitToTrails(map: maplibregl.Map, trails: MapTrail[]): boolean {
  const withStart = trails.filter(
    (t) => t.startLat != null && t.startLng != null,
  );
  const first = withStart[0];
  if (!first) return false;

  const bounds = withStart.reduce(
    (b, t) => b.extend([t.startLng!, t.startLat!]),
    new maplibregl.LngLatBounds(
      [first.startLng!, first.startLat!],
      [first.startLng!, first.startLat!],
    ),
  );
  map.fitBounds(bounds, { padding: 60, maxZoom: 12, animate: false });
  return true;
}

async function selectTrail(
  map: maplibregl.Map,
  popup: maplibregl.Popup,
  trail: MapTrail,
  // Génération de liste au moment du clic : si applyTrails est passé entre le
  // clic et la réponse, le tracé arrivé trop tard n'est pas dessiné.
  generation: { readonly current: number },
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
  const requestedGeneration = generation.current;
  try {
    const res = await fetch(`${API_URL}/trails/${trail.slug}`);
    if (!res.ok) return;
    const detail = (await res.json()) as { geometry: GeoJSON.Geometry };
    // La liste a été rechargée pendant le fetch : la sélection a été nettoyée,
    // dessiner maintenant afficherait un tracé fantôme.
    if (generation.current !== requestedGeneration) return;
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
