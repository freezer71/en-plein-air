"use client";

import type { UserTrailDetail } from "@epa/api-client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { EffortBadge } from "@/components/effort-badge";
import { ElevationProfile } from "@/components/elevation-profile";
import { UserTrailMap } from "@/components/user-trail-map";
import { formatDuration } from "@/lib/api";
import { api, fetchWithAuth, useSession } from "@/lib/web-session";

type LoadState = "loading" | "notfound" | UserTrailDetail;

export default function MesTraceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const status = useSession((s) => s.status);
  const [trail, setTrail] = useState<LoadState>("loading");

  useEffect(() => {
    if (status !== "signedIn") return;
    api
      .GET("/me/trails/{trailId}", { params: { path: { trailId: id } } })
      .then((res) => setTrail(res.data ?? "notfound"))
      .catch(() => setTrail("notfound"));
  }, [status, id]);

  const exportGpx = useCallback(async () => {
    if (typeof trail !== "object") return;
    const res = await fetchWithAuth(`/me/trails/${id}/gpx`);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${trail.name}.gpx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [id, trail]);

  const remove = useCallback(async () => {
    if (!window.confirm("Supprimer définitivement cette trace ?")) return;
    const res = await api.DELETE("/me/trails/{trailId}", {
      params: { path: { trailId: id } },
    });
    if (!res.error) router.push("/mes-traces");
  }, [id, router]);

  const [recomputing, setRecomputing] = useState(false);
  const recompute = useCallback(async () => {
    setRecomputing(true);
    const res = await api.POST("/me/trails/{trailId}/recompute", {
      params: { path: { trailId: id } },
    });
    setRecomputing(false);
    if (!res.error && res.data) setTrail(res.data);
  }, [id]);

  if (status === "signedOut") {
    return (
      <main className="flex flex-1 items-center justify-center px-6 py-24 text-center">
        <p className="text-ink-soft">
          <Link href="/connexion" className="text-blaze underline underline-offset-4">
            Connectez-vous
          </Link>{" "}
          pour consulter vos traces.
        </p>
      </main>
    );
  }

  if (trail === "loading") return null;

  if (trail === "notfound") {
    return (
      <main className="flex flex-1 items-center justify-center px-6 py-24 text-center">
        <p className="text-ink-soft">
          Trace introuvable.{" "}
          <Link href="/mes-traces" className="text-blaze underline underline-offset-4">
            Retour à mes traces
          </Link>
        </p>
      </main>
    );
  }

  const geometry = trail.geometry as unknown as GeoJSON.MultiLineString;
  const waterCount = trail.pois.filter((p) => p.kind === "water").length;
  const campCount = trail.pois.filter((p) => p.kind === "camp").length;

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-12">
      <Link
        href="/mes-traces"
        className="text-sm text-ink-soft underline-offset-4 hover:underline">
        ← Mes traces
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-semibold tracking-tight">
            {trail.name}
          </h1>
          <p className="mt-2 text-sm text-ink-soft">
            {(trail.lengthM / 1000).toFixed(1)} km
            {trail.ascentM != null && <> · +{trail.ascentM} m</>}
            {trail.descentM != null && <> · −{trail.descentM} m</>}
            {trail.durationEstMin != null && <> · {formatDuration(trail.durationEstMin)}</>}
          </p>
          {trail.effortLevel != null && (
            <div className="mt-3">
              <EffortBadge level={trail.effortLevel} />
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={() => void recompute()}
            disabled={recomputing}
            className="rounded-full border border-contour px-4 py-2 text-sm font-semibold hover:border-blaze hover:text-blaze disabled:opacity-50">
            {recomputing ? "Recherche…" : "Recalculer les points d'intérêt"}
          </button>
          <button
            onClick={() => void exportGpx()}
            className="rounded-full border border-contour px-4 py-2 text-sm font-semibold hover:border-blaze hover:text-blaze">
            Exporter GPX
          </button>
          <button
            onClick={() => void remove()}
            className="rounded-full border border-contour px-4 py-2 text-sm font-semibold text-blaze hover:bg-blaze hover:text-white">
            Supprimer
          </button>
        </div>
      </div>

      {trail.description && (
        <p className="mt-4 text-sm text-ink-soft">{trail.description}</p>
      )}

      <div className="mt-8">
        <UserTrailMap
          geometry={geometry}
          spots={trail.bivouacSpots}
          pois={trail.pois}
        />
      </div>

      <div className="mt-4 rounded-2xl border border-contour bg-paper-raised p-5 text-sm text-ink-soft">
        {(waterCount > 0 || campCount > 0) && (
          <p>
            💧 {waterCount} point{waterCount > 1 ? "s" : ""} d&apos;eau · 🏕{" "}
            {campCount} aire{campCount > 1 ? "s" : ""} de bivouac sur le tracé
          </p>
        )}
        {trail.bivouacSpots.length > 0 && (
          <p className="mt-1">
            ⛺ {trail.bivouacSpots.length} emplacement
            {trail.bivouacSpots.length > 1 ? "s" : ""} de bivouac suggéré
            {trail.bivouacSpots.length > 1 ? "s" : ""} — terrain peu pentu, à
            distance raisonnable de l&apos;eau. Vérifiez la réglementation locale
            avant de camper.
          </p>
        )}
        {waterCount > 0 && (
          <p className="mt-1 text-xs text-ink-faint">
            Potabilité issue d&apos;OpenStreetMap, jamais garantie — traitez
            l&apos;eau en montagne.
          </p>
        )}
        {trail.pois.length === 0 && (
          <p>
            Aucun point d&apos;eau ni aire de bivouac trouvé le long du tracé.{" "}
            <button
              onClick={() => void recompute()}
              disabled={recomputing}
              className="font-semibold text-blaze underline underline-offset-4 disabled:opacity-50">
              {recomputing ? "Recherche…" : "Relancer la recherche"}
            </button>
          </p>
        )}
      </div>

      {trail.elevationProfile && trail.elevationProfile.length > 1 && (
        <div className="mt-8">
          <ElevationProfile
            profile={trail.elevationProfile as [number, number][]}
          />
        </div>
      )}
    </main>
  );
}
