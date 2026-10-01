"use client";

import type { BivouacSpot, TrailDetail } from "@epa/api-client";
import { formatDurationMin, formatKmValue } from "@epa/core";
import Link from "next/link";

import { ArrowLeftIcon } from "@/components/icons";
import { TripPlanner } from "@/components/trip-planner";

/**
 * Présentation partagée de la planification de trip, rendue à l'identique
 * depuis le Server Component (sentier public) ou le repli client (trace privée
 * du propriétaire).
 */
export function PlanifierView({
  trail,
  spots,
}: {
  trail: TrailDetail;
  spots: BivouacSpot[];
}) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
      <nav className="text-sm">
        <Link
          href={`/sentiers/${trail.slug}`}
          className="inline-flex items-center gap-1.5 text-ink-faint underline-offset-4 hover:text-ink hover:underline">
          <ArrowLeftIcon size={14} />
          {trail.name}
        </Link>
      </nav>
      <h1 className="mt-5 font-display text-4xl font-semibold tracking-tight">
        Planifier un trip — {trail.name}
      </h1>
      <p className="mt-1 text-sm text-ink-soft">
        {formatKmValue(trail.lengthM)} km
        {trail.ascentM != null && ` · +${trail.ascentM} m`}
        {trail.durationEstMin != null && ` · ${formatDurationMin(trail.durationEstMin)}`}
      </p>

      <TripPlanner
        trail={{
          id: trail.id,
          name: trail.name,
          lengthM: trail.lengthM,
          elevationProfile: (trail.elevationProfile ?? []) as [number, number][],
        }}
        spots={spots}
      />
    </main>
  );
}
