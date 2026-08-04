"use client";

import type * as GeoJSON from "geojson";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import type { BivouacSpot, TrailPoi, Trip } from "@epa/api-client";
import {
  buildChecklist,
  computeStages,
  cutCandidates,
  formatDistanceM,
  formatDurationMin,
  weatherForChecklist,
  type DailyOutlook,
  type PackZone,
} from "@epa/core";

import { ChecklistView } from "@/components/checklist-view";
import { ElevationProfile } from "@/components/elevation-profile";
import { ArrowLeftIcon, PrinterIcon } from "@/components/icons";
import { PackDiagram } from "@/components/pack-diagram";
import { ProvisionsBlock } from "@/components/provisions-block";
import { api, useSession } from "@/lib/web-session";
import { t } from "@/lib/i18n";

interface TrailDetail {
  lengthM: number;
  elevationProfile?: number[][];
  geometry?: unknown;
}

export default function TripDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const status = useSession((s) => s.status);

  const [trip, setTrip] = useState<Trip | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [trail, setTrail] = useState<TrailDetail | null>(null);
  const [spots, setSpots] = useState<BivouacSpot[]>([]);
  const [pois, setPois] = useState<TrailPoi[]>([]);
  const [daily, setDaily] = useState<DailyOutlook[]>([]);
  const [cuts, setCuts] = useState<number[]>([]);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [zone, setZone] = useState<PackZone | null>(null);

  useEffect(() => {
    if (status !== "signedIn" || !id) return;
    api
      .GET("/me/trips/{tripId}", { params: { path: { tripId: id } } })
      .then((res) => {
        if (!res.data) {
          setNotFound(true);
          return;
        }
        setTrip(res.data);
        setCuts(res.data.cuts);
        setCheckedIds(res.data.checkedItems);
      })
      .catch(() => setNotFound(true));
  }, [status, id]);

  const slug = trip?.trail.slug;
  useEffect(() => {
    if (!slug) return;
    void api
      .GET("/trails/{slug}", { params: { path: { slug } } })
      .then((res) => setTrail((res.data as TrailDetail) ?? null));
    void api
      .GET("/trails/{slug}/bivouac-spots", { params: { path: { slug } } })
      .then((res) => setSpots(res.data?.spots ?? []));
    void api
      .GET("/trails/{slug}/pois", { params: { path: { slug } } })
      .then((res) => setPois(res.data?.pois ?? []));
  }, [slug]);

  // Météo au départ du tracé : conditionne la checklist (fenêtre du trip).
  useEffect(() => {
    if (!trail?.geometry) return;
    const coords = (trail.geometry as GeoJSON.MultiLineString).coordinates.flat();
    const start = coords[0];
    if (!start) return;
    void api
      .GET("/weather", {
        params: {
          query: {
            lat: Math.round(start[1]! * 100) / 100,
            lng: Math.round(start[0]! * 100) / 100,
          },
        },
      })
      .then((res) => setDaily((res.data?.daily as DailyOutlook[]) ?? []));
  }, [trail]);

  const profile = (trail?.elevationProfile ?? []) as [number, number][];
  const stages = useMemo(
    () => (trail ? computeStages(profile, trail.lengthM, spots, cuts) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [trail, spots, cuts],
  );

  const sections = useMemo(() => {
    if (!trip) return [];
    const weather =
      daily.length > 0
        ? weatherForChecklist(daily, trip.startDate, trip.days)
        : undefined;
    return buildChecklist({ days: trip.days, people: trip.partySize, weather });
  }, [trip, daily]);

  const toggle = (itemId: string) => {
    if (!trip) return;
    const next = checkedIds.includes(itemId)
      ? checkedIds.filter((i) => i !== itemId)
      : [...checkedIds, itemId];
    setCheckedIds(next);
    void api.PATCH("/me/trips/{tripId}", {
      params: { path: { tripId: trip.id } },
      body: { checkedItems: next },
    });
  };

  const changeCut = (index: number, alongM: number) => {
    if (!trip) return;
    const next = [...cuts];
    next[index] = alongM;
    setCuts(next);
    void api.PATCH("/me/trips/{tripId}", {
      params: { path: { tripId: trip.id } },
      body: { cuts: next },
    });
  };

  const remove = async () => {
    if (!trip || !window.confirm(t("trips.confirmDelete"))) return;
    await api.DELETE("/me/trips/{tripId}", { params: { path: { tripId: trip.id } } });
    router.push("/trips");
  };

  if (status === "signedOut") {
    return (
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-12">
        <p className="mt-16 text-center text-ink-soft">
          <Link href="/connexion" className="text-blaze underline underline-offset-4">
            Connectez-vous
          </Link>{" "}
          pour retrouver vos trips multi-jours.
        </p>
      </main>
    );
  }
  if (notFound) {
    return (
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-12">
        <p className="mt-16 text-center text-ink-soft">{t("trips.loadError")}</p>
      </main>
    );
  }
  if (!trip) return <main className="flex-1" />;

  const waterCount = pois.filter((p) => p.kind === "water").length;
  const totalItems = sections.reduce((sum, s) => sum + s.items.length, 0);

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10 print:max-w-none print:py-2">
      <nav className="text-sm print:hidden">
        <Link
          href="/trips"
          className="inline-flex items-center gap-1.5 text-ink-faint underline-offset-4 hover:text-ink hover:underline">
          <ArrowLeftIcon size={14} />
          {t("trips.title")}
        </Link>
      </nav>

      <header className="mt-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-semibold tracking-tight">
            {trip.trail.name}
          </h1>
          <p className="mt-1 text-sm text-ink-soft">
            {t("trips.dayCount", { count: trip.days })}
            {" · "}
            {t("trips.peopleCount", { count: trip.partySize })}
            {trip.startDate && ` · ${t("trips.departOn", { date: trip.startDate })}`}
          </p>
        </div>
        <div className="flex items-center gap-3 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            data-testid="trip-print"
            className="inline-flex items-center gap-2 rounded-full border border-contour px-4 py-1.5 text-sm font-semibold text-ink-soft hover:border-ink hover:text-ink">
            <PrinterIcon size={16} />
            Imprimer
          </button>
          <button
            type="button"
            onClick={() => void remove()}
            data-testid="trip-delete"
            className="rounded-full border border-blaze px-4 py-1.5 text-sm font-semibold text-blaze hover:bg-blaze hover:text-white">
            {t("trips.delete")}
          </button>
        </div>
      </header>

      {profile.length > 1 && (
        <div className="mt-8 rounded-2xl border border-contour bg-paper-raised p-6 print:hidden">
          <ElevationProfile profile={profile} cutsM={cuts} />
        </div>
      )}

      <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="trip-stages">
        {stages.map((stage) => (
          <li
            key={stage.dayIndex}
            className="rounded-2xl border border-contour bg-paper-raised p-4">
            <h3 className="font-display text-lg font-semibold">
              {t("trips.stage", { n: stage.dayIndex + 1 })}
            </h3>
            <p className="text-sm text-ink-soft">
              {t("trips.stageSummary", {
                distance: formatDistanceM(stage.distanceM),
                dplus: Math.round(stage.ascentM),
                duration: formatDurationMin(stage.durationMin),
              })}
            </p>
            <p className="mt-1 text-sm text-ink-faint">
              {stage.dayIndex === stages.length - 1
                ? t("trips.endAtFinish")
                : stage.endSpot
                  ? t("trips.endAtSpot", { km: (stage.endM / 1000).toFixed(1) })
                  : t("trips.endNoSpot", { km: (stage.endM / 1000).toFixed(1) })}
            </p>
          </li>
        ))}
      </ol>

      {cuts.length > 0 && (
        <div className="mt-8 space-y-3 print:hidden">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-faint">
            {t("trips.moveCut")}
          </h2>
          {cuts.map((cut, i) => {
            const candidates = trail
              ? cutCandidates(spots, cuts, i, trail.lengthM)
              : [];
            return (
              <label key={i} className="flex items-center gap-3">
                <span className="w-16 text-sm text-ink-soft">
                  {t("trips.stage", { n: i + 1 })}
                </span>
                <select
                  value={cut}
                  data-testid={`cut-select-${i}`}
                  onChange={(e) => changeCut(i, Number(e.target.value))}
                  className="rounded-lg border border-contour bg-paper-raised px-3 py-1.5">
                  {!candidates.some((s) => s.alongM === cut) && (
                    <option value={cut}>
                      {t("trips.endNoSpot", { km: (cut / 1000).toFixed(1) })}
                    </option>
                  )}
                  {candidates.map((s) => (
                    <option key={s.alongM} value={s.alongM}>
                      {t("trips.endAtSpot", { km: (s.alongM / 1000).toFixed(1) })}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
      )}

      <section className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold">
            {t("checklist.title")}
          </h2>
          <span className="text-sm text-ink-faint" data-testid="checklist-progress">
            {t("checklist.progress", { done: checkedIds.length, total: totalItems })}
          </span>
        </div>
        <div className="mt-4 grid gap-8 md:grid-cols-[280px_1fr] print:block">
          <div className="print:hidden">
            <PackDiagram selectedZone={zone} onZonePress={setZone} />
          </div>
          <div className="print-checklist">
            <ChecklistView
              sections={sections}
              checkedIds={checkedIds}
              onToggle={toggle}
              highlightZone={zone}
            />
          </div>
        </div>
      </section>

      <div className="mt-10">
        <ProvisionsBlock
          days={trip.days}
          people={trip.partySize}
          waterPointCount={waterCount}
        />
      </div>
    </main>
  );
}
