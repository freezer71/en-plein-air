"use client";

import type * as GeoJSON from "geojson";
import type {
  BivouacSpot,
  TrailDetail,
  TrailPoi,
  TrailReglementation,
} from "@epa/api-client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  defaultEntitlements,
  formatDurationMin,
  formatKmValue,
  formatTrailName,
  hasFeature,
  toPolyline,
} from "@epa/core";

import { EffortBadge } from "@/components/effort-badge";
import { ElevationProfile, type ScrubPoint } from "@/components/elevation-profile";
import { EmergencyCard } from "@/components/emergency-card";
import { FavoriteButton } from "@/components/favorite-button";
import {
  ArrowLeftIcon,
  BackpackIcon,
  DownloadIcon,
  GlobeIcon,
  Icon,
  LockIcon,
  WaterIcon,
} from "@/components/icons";
import { TrailPoiMap } from "@/components/trail-poi-map";
import { TrailRegulationCard } from "@/components/trail-regulation-card";
import { WeatherWindows } from "@/components/weather-windows";
import { t } from "@/lib/i18n";
import { trailSummary } from "@/lib/trail-seo";
import { api, fetchWithAuth, useSession } from "@/lib/web-session";

// URL de l'API vue du navigateur (l'export GPX d'une trace publique est un
// lien direct ; pour une trace privée on télécharge le blob avec le token).
const PUBLIC_API_URL =
  process.env.NEXT_PUBLIC_EPA_API_URL ?? "http://localhost:8781/v1";

interface Props {
  initialTrail: TrailDetail;
  initialSpots: BivouacSpot[];
  initialPois: TrailPoi[];
  /** null = réglementation indisponible : l'encart n'est pas rendu. */
  initialReglementation: TrailReglementation | null;
}

/**
 * Présentation partagée d'une fiche sentier, rendue à l'identique :
 * - pour un sentier public, depuis le Server Component (données pré-résolues) ;
 * - pour une trace privée, depuis le repli client (chargée avec le token).
 * Quand l'utilisateur connecté est le propriétaire de la trace, une barre de
 * commandes (publier/repasser en privé, recalculer les POI, supprimer)
 * apparaît — la trace importée a exactement les mêmes fonctions qu'un sentier
 * du catalogue (guidage mobile, planification de trip, favori, checkpoints).
 */
export function TrailDetailView({
  initialTrail,
  initialSpots,
  initialPois,
  initialReglementation,
}: Props) {
  const router = useRouter();
  const user = useSession((s) => s.user);
  const [trail, setTrail] = useState(initialTrail);
  const [spots, setSpots] = useState(initialSpots);
  const [pois, setPois] = useState(initialPois);
  const [busy, setBusy] = useState<null | "recompute" | "visibility" | "delete">(null);

  const isOwner = user?.id != null && user.id === trail.ownerId;
  const slug = trail.slug;

  // Enrichissement serveur (eau, bivouacs) encore en cours après un import :
  // la fiche se met à jour toute seule par polling borné du détail, jusqu'au
  // statut final ("done"/"failed") — ou au timeout, où l'on rend la main au
  // bouton « Relancer la recherche ».
  const [enrichTimedOut, setEnrichTimedOut] = useState(false);
  const enriching =
    isOwner && trail.enrichmentStatus === "pending" && !enrichTimedOut;
  useEffect(() => {
    if (!enriching) return;
    const interval = setInterval(() => {
      void (async () => {
        const res = await api.GET("/me/trails/{trailId}", {
          params: { path: { trailId: trail.id } },
        });
        if (!res.error && res.data) {
          setTrail(res.data);
          setSpots(res.data.bivouacSpots);
          setPois(res.data.pois);
        }
      })();
    }, 4000);
    const timeout = setTimeout(() => setEnrichTimedOut(true), 60_000);
    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [enriching, trail.id]);

  const recompute = useCallback(async () => {
    setBusy("recompute");
    const res = await api.POST("/me/trails/{trailId}/recompute", {
      params: { path: { trailId: trail.id } },
    });
    setBusy(null);
    if (!res.error && res.data) {
      setTrail(res.data);
      setSpots(res.data.bivouacSpots);
      setPois(res.data.pois);
    }
  }, [trail.id]);

  const toggleVisibility = useCallback(async () => {
    const next = trail.visibility === "public" ? "private" : "public";
    setBusy("visibility");
    const res = await api.PATCH("/me/trails/{trailId}", {
      params: { path: { trailId: trail.id } },
      body: { visibility: next },
    });
    setBusy(null);
    if (!res.error && res.data) setTrail(res.data);
  }, [trail.id, trail.visibility]);

  const remove = useCallback(async () => {
    if (!window.confirm("Supprimer définitivement cette trace ?")) return;
    setBusy("delete");
    const res = await api.DELETE("/me/trails/{trailId}", {
      params: { path: { trailId: trail.id } },
    });
    setBusy(null);
    if (!res.error) router.push("/mes-traces");
  }, [trail.id, router]);

  const downloadPrivateGpx = useCallback(async () => {
    const res = await fetchWithAuth(`/trails/${slug}/gpx`);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}.gpx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [slug]);

  const geometry = trail.geometry as unknown as GeoJSON.MultiLineString;
  const coords = geometry.coordinates.flat();
  const mid = coords[Math.floor(coords.length / 2)];
  const elevation = trail.elevationProfile?.[0]?.[1];

  // Survol du profil altimétrique → pointeur sur le tracé. La polyligne est
  // mémoïsée : son identité sert de clé au cache de positions du profil, qui
  // repartirait de zéro à chaque re-rendu (donc à chaque mouvement de souris)
  // si on la reconstruisait à la volée.
  const [scrub, setScrub] = useState<ScrubPoint | null>(null);
  const line = useMemo(() => toPolyline(geometry), [geometry]);

  const waterCount = pois.filter((p) => p.kind === "water").length;
  const campCount = pois.filter((p) => p.kind === "camp").length;

  const stats: [string, string][] = [
    ["Distance", `${formatKmValue(trail.lengthM)} km`],
  ];
  if (trail.ascentM != null) stats.push(["Dénivelé +", `${trail.ascentM} m`]);
  if (trail.descentM != null) stats.push(["Dénivelé -", `${trail.descentM} m`]);
  if (trail.durationEstMin != null)
    stats.push(["Durée estimée", formatDurationMin(trail.durationEstMin)]);
  if (trail.technicityLevel != null)
    stats.push(["Technicité", `${trail.technicityLevel}/5`]);
  if (trail.riskLevel != null) stats.push(["Risque", `${trail.riskLevel}/5`]);

  return (
    <main className="flex-1">
      <div className="mx-auto w-full max-w-6xl px-6 py-10">
        <nav className="text-sm">
          <Link
            href={isOwner ? "/mes-traces" : "/sentiers"}
            className="inline-flex items-center gap-1.5 text-ink-faint underline-offset-4 hover:text-ink hover:underline">
            <ArrowLeftIcon size={14} />
            {isOwner ? "Mes traces" : "Tous les sentiers"}
          </Link>
        </nav>

        <header className="mt-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">
                {formatTrailName(trail.name)}
              </h1>
              {trail.ref && (
                <span className="rounded bg-paper-sunken px-2 py-1 text-xs font-semibold tracking-wide text-ink-soft">
                  {trail.ref}
                </span>
              )}
              {trail.effortLevel != null && (
                <EffortBadge level={trail.effortLevel} />
              )}
              {isOwner && trail.visibility === "private" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-paper-sunken px-2.5 py-1 text-xs font-semibold text-ink-soft">
                  <LockIcon size={12} />
                  {t("userTrails.visibilityPrivate")}
                </span>
              )}
              {isOwner && trail.visibility === "public" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-blaze/10 px-2.5 py-1 text-xs font-semibold text-blaze">
                  <GlobeIcon size={12} />
                  {t("userTrails.visibilityPublic")}
                </span>
              )}
            </div>
            <p className="mt-4 max-w-2xl leading-relaxed text-ink" data-testid="trail-summary">
              {trailSummary(trail)}
            </p>
            {trail.description && (
              <p className="mt-3 max-w-2xl leading-relaxed text-ink-soft">
                {trail.description}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {hasFeature(defaultEntitlements(), "multi_day_planning") && (
              <Link
                href={`/sentiers/${slug}/planifier`}
                data-testid="trail-plan-trip"
                className="inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full bg-ink px-4 text-sm font-semibold text-paper-raised transition-colors hover:bg-blaze">
                <BackpackIcon size={16} />
                Planifier ce trip
              </Link>
            )}
            {trail.visibility === "public" ? (
              <a
                href={`${PUBLIC_API_URL}/trails/${slug}/gpx`}
                download={`${slug}.gpx`}
                data-testid="trail-export-gpx"
                className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full border border-contour px-4 text-sm font-semibold text-ink-soft transition-colors hover:border-ink hover:text-ink">
                <DownloadIcon size={15} />
                GPX
              </a>
            ) : (
              <button
                onClick={() => void downloadPrivateGpx()}
                data-testid="trail-export-gpx"
                className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full border border-contour px-4 text-sm font-semibold text-ink-soft transition-colors hover:border-ink hover:text-ink">
                <DownloadIcon size={15} />
                GPX
              </button>
            )}
            <FavoriteButton trailId={trail.id} />
          </div>
        </header>

        {isOwner && (
          <div className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-contour bg-paper-raised px-5 py-4">
            <span className="text-sm text-ink-soft">
              {trail.visibility === "public"
                ? "Cette trace est visible de tous dans le catalogue."
                : "Cette trace n'est visible que de vous."}
            </span>
            <div className="ml-auto flex flex-wrap gap-2">
              <button
                onClick={() => void toggleVisibility()}
                disabled={busy === "visibility"}
                className="rounded-full bg-ink px-4 py-1.5 text-sm font-semibold text-paper-raised transition-colors hover:bg-blaze disabled:opacity-50">
                {busy === "visibility"
                  ? "…"
                  : trail.visibility === "public"
                    ? "Repasser en privé"
                    : "Publier"}
              </button>
              <button
                onClick={() => void recompute()}
                disabled={busy === "recompute"}
                className="rounded-full border border-contour px-4 py-1.5 text-sm font-semibold hover:border-blaze hover:text-blaze disabled:opacity-50">
                {busy === "recompute" ? "Recherche…" : "Recalculer les POI"}
              </button>
              <button
                onClick={() => void remove()}
                disabled={busy === "delete"}
                className="rounded-full border border-contour px-4 py-1.5 text-sm font-semibold text-blaze hover:bg-blaze hover:text-white disabled:opacity-50">
                Supprimer
              </button>
            </div>
          </div>
        )}

        <dl className="mt-8 flex flex-wrap gap-x-12 gap-y-5">
          {stats.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs uppercase tracking-wider text-ink-faint">
                {label}
              </dt>
              <dd className="mt-0.5 font-display text-2xl font-semibold">
                {value}
              </dd>
            </div>
          ))}
        </dl>

        <div className="mt-10">
          <TrailPoiMap
            slug={slug}
            geometry={geometry}
            spots={spots}
            pois={pois}
            highlightPoint={scrub ? { lat: scrub.lat, lng: scrub.lng } : null}
            // Le profil passe par `underMap` pour se retrouver juste sous le
            // canevas de carte, avant le panneau checkpoints : le survol n'a
            // d'intérêt que si le pointeur posé sur le tracé est visible en
            // même temps — les deux décrivent le même terrain.
            underMap={
              trail.elevationProfile && trail.elevationProfile.length > 1 ? (
                <div className="mt-3 rounded-2xl border border-contour bg-paper-raised px-5 py-4">
                  <ElevationProfile
                    profile={trail.elevationProfile as [number, number][]}
                    line={line}
                    onScrub={setScrub}
                  />
                </div>
              ) : null
            }
          />
        </div>

        <div className="mt-4 text-sm text-ink-soft">
          {(waterCount > 0 || campCount > 0) && (
            <p>
              <WaterIcon size={14} className="mr-1 inline-block align-[-0.15em]" />
              {waterCount} point{waterCount > 1 ? "s" : ""} d&apos;eau ·{" "}
              <Icon
                name="camp"
                size={14}
                className="mr-1 inline-block align-[-0.15em]"
              />
              {campCount} aire{campCount > 1 ? "s" : ""} de bivouac sur le tracé
            </p>
          )}
          {waterCount > 0 && (
            <p className="mt-1 text-xs text-ink-faint">
              Points d&apos;eau issus de la BD TOPO IGN — potabilité jamais
              garantie, traitez l&apos;eau en montagne.
            </p>
          )}
          {isOwner && enriching && (
            <p className="flex items-center gap-2" data-testid="trail-enriching">
              <span className="inline-block size-3.5 animate-spin rounded-full border-2 border-contour border-t-blaze" />
              Recherche des points d&apos;eau et bivouacs le long de la trace…
            </p>
          )}
          {isOwner && !enriching && pois.length === 0 && (
            <p>
              {trail.enrichmentStatus === "failed"
                ? "La recherche des points d'eau a échoué (source IGN indisponible)."
                : "Aucun point d'eau ni aire de bivouac trouvé le long du tracé."}{" "}
              <button
                onClick={() => void recompute()}
                disabled={busy === "recompute"}
                className="font-semibold text-blaze underline underline-offset-4 disabled:opacity-50">
                {busy === "recompute" ? "Recherche…" : "Relancer la recherche"}
              </button>
            </p>
          )}
        </div>

        <TrailRegulationCard reglementation={initialReglementation} />

        <EmergencyCard />

        {mid && (
          <WeatherWindows
            lat={mid[1]}
            lng={mid[0]}
            elevation={elevation != null ? Math.round(elevation) : undefined}
            durationEstMin={trail.durationEstMin}
          />
        )}

        <p className="mt-10 text-xs text-ink-faint">
          Cotation et durée estimées automatiquement — elles ne remplacent ni
          votre préparation ni votre jugement. Tracé dérivé d&apos;
          <a
            className="underline"
            href="https://www.openstreetmap.org/copyright">
            OpenStreetMap
          </a>{" "}
          (ODbL).
        </p>
      </div>
    </main>
  );
}
