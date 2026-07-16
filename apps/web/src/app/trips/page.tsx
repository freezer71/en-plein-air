"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { Trip } from "@epa/api-client";
import { formatDurationMin } from "@epa/core";

import { api, useSession } from "@/lib/web-session";
import { t } from "@/lib/i18n";

export default function TripsPage() {
  const status = useSession((s) => s.status);
  const [trips, setTrips] = useState<Trip[] | null>(null);

  useEffect(() => {
    if (status !== "signedIn") return;
    api
      .GET("/me/trips")
      .then((res) => setTrips(res.data?.trips ?? []))
      .catch(() => setTrips([]));
  }, [status]);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12">
      <h1 className="font-display text-4xl font-semibold tracking-tight">
        {t("trips.title")}
      </h1>
      <p className="mt-1 text-sm text-ink-soft">
        Synchronisés avec l&apos;application mobile.
      </p>

      {status === "signedOut" && (
        <p className="mt-16 text-center text-ink-soft">
          <Link href="/connexion" className="text-blaze underline underline-offset-4">
            Connectez-vous
          </Link>{" "}
          pour retrouver vos trips multi-jours.
        </p>
      )}

      {status === "signedIn" && trips && trips.length === 0 && (
        <p className="mt-16 text-center text-ink-soft">
          Aucun trip planifié —{" "}
          <Link href="/sentiers" className="text-blaze underline underline-offset-4">
            ouvrez une fiche sentier
          </Link>{" "}
          et cliquez « {t("trips.plan")} ».
        </p>
      )}

      {trips && trips.length > 0 && (
        <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {trips.map((trip) => (
            <li key={trip.id}>
              <Link
                href={`/trips/${trip.id}`}
                data-testid={`trip-${trip.id}`}
                className="block rounded-2xl border border-contour bg-paper-raised p-5 transition-colors hover:border-ink">
                <h2 className="font-display text-xl font-semibold">
                  {trip.trail.name}
                </h2>
                <p className="mt-1 text-sm text-ink-soft">
                  {t("trips.dayCount", { count: trip.days })}
                  {" · "}
                  {t("trips.peopleCount", { count: trip.partySize })}
                  {trip.trail.durationEstMin != null &&
                    ` · ${formatDurationMin(trip.trail.durationEstMin)}`}
                </p>
                {trip.startDate && (
                  <p className="mt-1 text-xs text-ink-faint">
                    {t("trips.departOn", { date: trip.startDate })}
                  </p>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
