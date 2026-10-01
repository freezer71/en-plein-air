"use client";

import type * as GeoJSON from "geojson";
import type { BivouacSpot, Checkpoint, CheckpointKind, TrailPoi } from "@epa/api-client";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { formatKmValue, iconSvgMarkup, type UiIconName } from "@epa/core";

import { Icon, TentIcon, WaterIcon } from "@/components/icons";
import { api, useSession } from "@/lib/web-session";
import { initialMapStyleUrl, MapStyleToggle, trailLineColor } from "@/lib/map-styles";
import { ZonesToggle } from "@/lib/zones-layer";

interface Props {
  slug: string;
  geometry: GeoJSON.MultiLineString;
  /** Emplacements de bivouac suggérés (calculés côté serveur). */
  spots: BivouacSpot[];
  /** POI BD TOPO proches du tracé : points d'eau, aires de bivouac. */
  pois: TrailPoi[];
  /** Point à surligner sur le tracé (survol du profil altimétrique). */
  highlightPoint?: { lat: number; lng: number } | null;
  /** Bloc inséré entre le canevas de carte et le panneau checkpoints.
   *  Existe pour le profil altimétrique : survoler le profil pose un pointeur
   *  sur la carte, les deux doivent donc être visibles ensemble. Rendu après le
   *  panneau, il s'en retrouvait décalé de la hauteur de celui-ci et sortait de
   *  l'écran — la fonctionnalité devenait inutilisable. */
  underMap?: ReactNode;
}

export const CHECKPOINT_KINDS: {
  kind: CheckpointKind;
  icon: UiIconName;
  label: string;
}[] = [
  { kind: "bivouac", icon: "tente", label: "Bivouac" },
  { kind: "eau", icon: "eau", label: "Eau" },
  { kind: "ravitaillement", icon: "ravitaillement", label: "Ravitaillement" },
  { kind: "repos", icon: "repos", label: "Repos" },
  { kind: "vue", icon: "point-de-vue", label: "Point de vue" },
  { kind: "autre", icon: "epingle", label: "Autre" },
];

/** Encre des marqueurs posés sur un fond clair (pastille papier). */
const MARKER_INK = "var(--ink)";

const kindMeta = (kind: string) =>
  CHECKPOINT_KINDS.find((k) => k.kind === kind) ?? CHECKPOINT_KINDS[5];

/**
 * Carte de la fiche sentier : tracé, spots bivouac suggérés (tente sur pastille
 * verte) et checkpoints personnels — posés d'un clic en mode ajout.
 */
export function TrailPoiMap({
  slug,
  geometry,
  spots,
  pois,
  highlightPoint,
  underMap,
}: Props) {
  const router = useRouter();
  const status = useSession((s) => s.status);
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const highlightMarkerRef = useRef<maplibregl.Marker | null>(null);
  const [mapReady, setMapReady] = useState(false);

  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false);
  addingRef.current = adding;
  const [draft, setDraft] = useState<{ lat: number; lng: number } | null>(null);
  const [draftKind, setDraftKind] = useState<CheckpointKind>("bivouac");
  const [draftName, setDraftName] = useState("");
  const [busy, setBusy] = useState(false);

  const reload = useCallback(() => {
    if (useSession.getState().status !== "signedIn") return;
    api
      .GET("/trails/{slug}/checkpoints", { params: { path: { slug } } })
      .then((res) => setCheckpoints(res.data?.checkpoints ?? []))
      .catch(() => {});
  }, [slug]);

  useEffect(() => {
    if (status === "signedIn") reload();
    else setCheckpoints([]);
  }, [status, reload]);

  // Création différée de la carte (Strict Mode dev : cf. trail-map.tsx).
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    let map: maplibregl.Map | null = null;
    const deferred = setTimeout(() => {
      map = createTrailMap(el, geometry);
      map.on("click", (e) => {
        if (!addingRef.current) return;
        setDraft({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      });
      mapRef.current = map;
      setMapReady(true);
    }, 0);
    return () => {
      clearTimeout(deferred);
      mapRef.current = null;
      setMapReady(false);
      // Le marqueur de surbrillance disparaît avec la carte : sans ce reset, la
      // ref pointerait sur un marqueur orphelin qu'on croirait réutilisable.
      highlightMarkerRef.current = null;
      map?.remove();
    };
  }, [geometry]);

  // Synchronisation des marqueurs (spots suggérés + POI + checkpoints + brouillon).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    for (const spot of spots) {
      const el = document.createElement("div");
      // border-white fixe : contour blanc du marker pour le contraste sur la
      // carte. Orange quand l'emplacement est en zone réglementée (bivouac
      // toléré sous conditions) — les spots en zone interdite ne sont jamais
      // servis par l'API.
      el.className =
        "flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 border-white shadow-md " +
        (spot.reglemente ? "bg-warning" : "bg-success");
      // Pastille de couleur pleine → tente blanche pour le contraste.
      el.innerHTML = iconSvgMarkup("tente", { size: 16, color: "#ffffff" });
      el.title = spot.reglemente
        ? "Bivouac suggéré — zone réglementée"
        : "Emplacement de bivouac suggéré";
      const details = [
        spot.slopePct != null ? `pente ${spot.slopePct.toFixed(1).replace(".", ",")} %` : null,
        spot.waterDistM != null ? `eau à ${spot.waterDistM} m` : null,
        spot.elevationM != null ? `${spot.elevationM} m d'altitude` : null,
        `à ${formatKmValue(spot.alongM)} km du départ`,
      ]
        .filter(Boolean)
        .join(" · ");
      const avertissement = spot.reglemente
        ? `<br/><span style="display:inline-flex;align-items:flex-start;gap:4px;font-size:12px">${iconSvgMarkup(
            "alerte",
            { size: 13, color: "var(--warning)" },
          )}<span>En zone réglementée — bivouac toléré sous conditions, voir l'encart « Réglementation bivouac ».</span></span>`
        : "";
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([spot.lng, spot.lat])
        .setPopup(
          new maplibregl.Popup({ offset: 18 }).setHTML(
            `<strong>Bivouac suggéré</strong><br/><span style="font-size:12px">${details}</span>${avertissement}`,
          ),
        )
        .addTo(map);
      markersRef.current.push(marker);
    }

    for (const poi of pois) {
      const el = document.createElement("div");
      const isCamp = poi.kind === "camp";
      const filled = poi.nature === "fountain" || poi.nature === "capturedSpring";
      // border-white fixe : contour blanc du marker pour le contraste sur la carte.
      el.className =
        "flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 shadow-md " +
        (isCamp
          ? "border-white bg-warning"
          : filled
            ? "border-white bg-info"
            : "border-info bg-paper-raised");
      // Sur pastille pleine (fontaine, source captée), l'icône passe en blanc ;
      // sur fond papier (source naturelle non aménagée — nature "spring" ou
      // absente), elle reprend le bleu du liseré.
      el.innerHTML = iconSvgMarkup(isCamp ? "camp" : "eau", {
        size: 16,
        color: isCamp || filled ? "#ffffff" : "var(--info)",
      });
      const label = isCamp
        ? "Aire de bivouac"
        : poi.nature === "fountain"
          ? "Fontaine — potabilité non garantie"
          : poi.nature === "capturedSpring"
            ? "Source captée — eau à traiter"
            : poi.nature === "spring"
              ? "Source — eau à traiter"
              : "Point d'eau";
      el.title = poi.name || label;
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([poi.lng, poi.lat])
        .setPopup(
          new maplibregl.Popup({ offset: 18 }).setHTML(
            `<strong>${poi.name ? escapePoiHTML(poi.name) : label}</strong>` +
              (poi.name ? `<br/><span style="font-size:12px">${label}</span>` : "") +
              `<br/><span style="font-size:12px">à ${formatKmValue(poi.alongM)} km du départ</span>`,
          ),
        )
        .addTo(map);
      markersRef.current.push(marker);
    }

    for (const cp of checkpoints) {
      const meta = kindMeta(cp.kind);
      const el = document.createElement("div");
      el.className =
        "flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 border-white bg-paper-raised shadow-md";
      el.innerHTML = iconSvgMarkup(meta.icon, { size: 16, color: MARKER_INK });
      el.title = cp.name || meta.label;
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([cp.lng, cp.lat])
        .setPopup(
          new maplibregl.Popup({ offset: 18 }).setText(
            cp.name ? `${meta.label} — ${cp.name}` : meta.label,
          ),
        )
        .addTo(map);
      markersRef.current.push(marker);
    }

    if (draft) {
      const el = document.createElement("div");
      el.className =
        "flex h-8 w-8 items-center justify-center rounded-full border-2 border-dashed border-blaze bg-paper-raised shadow-md";
      el.innerHTML = iconSvgMarkup(kindMeta(draftKind).icon, {
        size: 18,
        color: "var(--blaze)",
      });
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([draft.lng, draft.lat])
        .addTo(map);
      markersRef.current.push(marker);
    }
  }, [spots, pois, checkpoints, draft, draftKind, mapReady]);

  // Surbrillance du point survolé sur le profil altimétrique — effet à part,
  // surtout pas une dépendance de celui ci-dessus : il détruit et recrée tous
  // les marqueurs, soit une cinquantaine de nœuds DOM à chaque mouvement de
  // souris. Ici le marqueur est créé une fois puis simplement déplacé.
  // Un Marker (élément DOM) plutôt qu'une source/couche : il survit aux
  // bascules de fond de carte, qui rejouent "style.load" sur un style vierge.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (!highlightPoint) {
      highlightMarkerRef.current?.remove();
      highlightMarkerRef.current = null;
      return;
    }
    const lngLat: [number, number] = [highlightPoint.lng, highlightPoint.lat];
    const existing = highlightMarkerRef.current;
    if (existing) {
      existing.setLngLat(lngLat);
      return;
    }
    const el = document.createElement("div");
    // bg-white fixe : halo blanc du pointeur, pour le contraste sur le fond de
    // carte quel que soit le thème. pointer-events-none : le pointeur ne doit
    // jamais voler un clic à la carte (pose de checkpoint, popups).
    el.className =
      "pointer-events-none flex h-5 w-5 items-center justify-center rounded-full bg-white shadow-md";
    const dot = document.createElement("div");
    dot.className = "h-[11px] w-[11px] rounded-full bg-blaze";
    el.append(dot);
    highlightMarkerRef.current = new maplibregl.Marker({ element: el })
      .setLngLat(lngLat)
      .addTo(map);
  }, [highlightPoint, mapReady]);

  const saveDraft = async () => {
    if (!draft) return;
    setBusy(true);
    const res = await api.POST("/trails/{slug}/checkpoints", {
      params: { path: { slug } },
      body: { kind: draftKind, name: draftName.trim(), lat: draft.lat, lng: draft.lng },
    });
    setBusy(false);
    if (res.data) {
      setCheckpoints((prev) => [...prev, res.data]);
      setDraft(null);
      setDraftName("");
      setAdding(false);
    }
  };

  const remove = async (id: string) => {
    setBusy(true);
    await api.DELETE("/me/checkpoints/{checkpointId}", {
      params: { path: { checkpointId: id } },
    });
    setBusy(false);
    setCheckpoints((prev) => prev.filter((c) => c.id !== id));
  };

  return (
    <div>
      <div
        ref={container}
        className={`h-96 w-full overflow-hidden rounded-xl border border-contour ${
          adding ? "cursor-crosshair" : ""
        }`}
      />

      {underMap}

      <div className="mt-4 rounded-2xl border border-contour bg-paper-raised p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold">
            Checkpoints &amp; bivouac
          </h2>
          {status === "signedIn" ? (
            <button
              onClick={() => {
                setAdding((v) => !v);
                setDraft(null);
              }}
              data-testid="poi-add-toggle"
              className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
                adding
                  ? "bg-paper-sunken text-ink"
                  : "bg-ink text-paper-raised hover:bg-blaze"
              }`}>
              {adding ? "Annuler" : "+ Ajouter un point"}
            </button>
          ) : (
            <button
              onClick={() => router.push("/connexion")}
              className="text-sm text-blaze underline underline-offset-4">
              Connectez-vous pour poser vos checkpoints
            </button>
          )}
        </div>

        {adding && !draft && (
          <p className="mt-3 text-sm text-ink-soft">
            Cliquez sur la carte à l&apos;endroit voulu — bivouac,
            ravitaillement, pause…
          </p>
        )}

        {draft && (
          <div className="mt-4 flex flex-wrap items-center gap-3" data-testid="poi-draft-form">
            <div className="flex flex-wrap gap-1.5">
              {CHECKPOINT_KINDS.map(({ kind, icon, label }) => (
                <button
                  key={kind}
                  onClick={() => setDraftKind(kind)}
                  aria-pressed={draftKind === kind}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm ${
                    draftKind === kind
                      ? "border-ink bg-ink text-paper-raised"
                      : "border-contour bg-paper-raised text-ink-soft hover:border-ink"
                  }`}>
                  <Icon name={icon} size={14} />
                  {label}
                </button>
              ))}
            </div>
            <input
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder="Nom (optionnel)"
              className="w-44 rounded-xl border border-contour bg-paper-raised px-3 py-1.5 text-sm outline-none placeholder:text-ink-faint focus:border-blaze"
            />
            <button
              onClick={() => void saveDraft()}
              disabled={busy}
              data-testid="poi-save"
              className="rounded-full bg-blaze px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
              Enregistrer
            </button>
          </div>
        )}

        <ul className="mt-4 space-y-2">
          {spots.length > 0 && (
            <li className="text-xs text-ink-faint">
              <TentIcon size={13} className="mr-1 inline-block align-[-0.15em]" />
              {spots.length} emplacement{spots.length > 1 ? "s" : ""} de bivouac
              suggéré{spots.length > 1 ? "s" : ""}{" "}
              sur le tracé — terrain peu pentu, à distance raisonnable de
              l&apos;eau. La légalité est traitée dans l&apos;encart
              « Réglementation bivouac » ci-dessous.
            </li>
          )}
          {pois.length > 0 && (
            <li className="text-xs text-ink-faint">
              <WaterIcon size={13} className="mr-1 inline-block align-[-0.15em]" />
              {pois.filter((p) => p.kind === "water").length}
              {" point(s) d'eau · "}
              <Icon
                name="camp"
                size={13}
                className="mr-1 inline-block align-[-0.15em]"
              />
              {pois.filter((p) => p.kind === "camp").length}
              {" aire(s) de bivouac (BD TOPO IGN). Potabilité jamais garantie — traitez l'eau en montagne."}
            </li>
          )}
          {checkpoints.map((cp) => {
            const meta = kindMeta(cp.kind);
            return (
              <li
                key={cp.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-contour px-3 py-2 text-sm">
                <span className="inline-flex items-center gap-1.5">
                  <Icon name={meta.icon} size={14} />
                  <strong>{meta.label}</strong>
                  {cp.name && <span className="text-ink-soft"> — {cp.name}</span>}
                </span>
                <button
                  onClick={() => void remove(cp.id)}
                  disabled={busy}
                  className="text-xs text-ink-faint underline-offset-4 hover:text-blaze hover:underline">
                  Supprimer
                </button>
              </li>
            );
          })}
          {status === "signedIn" && checkpoints.length === 0 && (
            <li className="text-sm text-ink-soft">
              Aucun checkpoint pour l&apos;instant.
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}

function escapePoiHTML(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function createTrailMap(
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
    style: initialMapStyleUrl(),
    bounds,
    fitBoundsOptions: { padding: 40 },
    // L'attribution est portée par MapStyleToggle (attribution IGN incluse).
    attributionControl: false,
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }));
  map.addControl(new MapStyleToggle());
  // Avant le "style.load" ci-dessous : les polygones zones sont ainsi créés
  // sous le tracé du sentier à chaque bascule de fond.
  map.addControl(new ZonesToggle());

  // "style.load" refire à chaque bascule de fond : le tracé est redessiné.
  map.on("style.load", () => {
    map.addSource("trail", {
      type: "geojson",
      data: { type: "Feature", properties: {}, geometry },
    });
    map.addLayer({
      id: "trail-casing",
      type: "line",
      source: "trail",
      /* fixe : casing blanc pour le contraste sur le fond de carte */
      paint: { "line-color": "#ffffff", "line-width": 7, "line-opacity": 0.9 },
      layout: { "line-cap": "round", "line-join": "round" },
    });
    map.addLayer({
      id: "trail-line",
      type: "line",
      source: "trail",
      // Ré-évalué à chaque "style.load" → suit le thème courant.
      paint: { "line-color": trailLineColor(), "line-width": 4 },
      layout: { "line-cap": "round", "line-join": "round" },
    });
  });

  return map;
}
