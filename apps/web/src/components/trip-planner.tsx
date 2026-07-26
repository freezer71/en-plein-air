"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import type { BivouacSpot } from "@epa/api-client";
import {
  computeStages,
  cutCandidates,
  formatDistanceM,
  formatDurationMin,
  suggestCuts,
} from "@epa/core";

import { ElevationProfile } from "@/components/elevation-profile";
import { MinusIcon, PlusIcon } from "@/components/icons";
import { api, useSession } from "@/lib/web-session";
import { t } from "@/lib/i18n";

interface PlannerTrail {
  id: string;
  name: string;
  lengthM: number;
  elevationProfile: [number, number][];
}

/**
 * Planificateur de trip multi-jours : jours/personnes/date, coupures
 * suggérées sur les spots bivouac (équilibrées par durée DIN33466) et
 * ajustables nuit par nuit, aperçu sur le profil altimétrique.
 */
export function TripPlanner({
  trail,
  spots,
}: {
  trail: PlannerTrail;
  spots: BivouacSpot[];
}) {
  const router = useRouter();
  const status = useSession((s) => s.status);
  const [days, setDays] = useState(2);
  const [people, setPeople] = useState(1);
  const [startDate, setStartDate] = useState("");
  const [cuts, setCuts] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    setCuts(suggestCuts(trail.elevationProfile, trail.lengthM, spots, days));
  }, [days, trail, spots]);

  const stages = useMemo(
    () => computeStages(trail.elevationProfile, trail.lengthM, spots, cuts),
    [trail, spots, cuts],
  );

  const submit = async () => {
    setSubmitting(true);
    setError(false);
    try {
      const res = await api.POST("/me/trips", {
        body: {
          trailId: trail.id,
          days,
          partySize: people,
          ...(startDate ? { startDate } : {}),
          cuts,
        },
      });
      if (res.data) {
        router.push(`/trips/${res.data.id}`);
        return;
      }
      setError(true);
    } catch {
      setError(true);
    }
    setSubmitting(false);
  };

  if (status === "signedOut") {
    return (
      <p className="mt-10 text-center text-ink-soft">
        <Link href="/connexion" className="text-blaze underline underline-offset-4">
          Connectez-vous
        </Link>{" "}
        pour planifier vos trips multi-jours.
      </p>
    );
  }

  return (
    <div className="mt-8 space-y-8">
      <div className="flex flex-wrap items-end gap-8">
        <NumberField
          label={t("trips.days")}
          value={days}
          min={1}
          max={14}
          onChange={setDays}
          testID="trip-days"
        />
        <NumberField
          label={t("trips.people")}
          value={people}
          min={1}
          max={12}
          onChange={setPeople}
          testID="trip-people"
        />
        <label className="block">
          <span className="text-xs uppercase tracking-wider text-ink-faint">
            {t("trips.startDate")}
          </span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            data-testid="trip-start-date"
            className="mt-1 block rounded-lg border border-contour bg-paper-raised px-3 py-1.5"
          />
        </label>
      </div>

      <div className="rounded-2xl border border-contour bg-paper-raised p-6">
        <ElevationProfile profile={trail.elevationProfile} cutsM={cuts} />
      </div>

      {cuts.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-faint">
            {t("trips.moveCut")}
          </h2>
          {cuts.map((cut, i) => {
            const candidates = cutCandidates(spots, cuts, i, trail.lengthM);
            return (
              <label key={i} className="flex items-center gap-3">
                <span className="w-16 text-sm text-ink-soft">
                  {t("trips.stage", { n: i + 1 })}
                </span>
                <select
                  value={cut}
                  data-testid={`cut-select-${i}`}
                  onChange={(e) => {
                    const next = [...cuts];
                    next[i] = Number(e.target.value);
                    setCuts(next);
                  }}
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

      <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="trip-stages">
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

      {error && <p className="text-sm text-blaze">{t("trips.createError")}</p>}
      <button
        type="button"
        onClick={() => void submit()}
        disabled={submitting}
        data-testid="trip-create"
        className="rounded-full bg-blaze px-6 py-2.5 font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50">
        {t("trips.create")}
      </button>
    </div>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  onChange,
  testID,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  testID: string;
}) {
  return (
    <div>
      <span className="text-xs uppercase tracking-wider text-ink-faint">{label}</span>
      <div className="mt-1 flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          data-testid={`${testID}-minus`}
          className="grid h-9 w-9 place-items-center rounded-full border border-contour hover:border-ink">
          <MinusIcon size={16} />
        </button>
        <span className="min-w-7 text-center font-display text-xl font-semibold" data-testid={`${testID}-value`}>
          {value}
        </span>
        <button
          type="button"
          onClick={() => onChange(Math.min(max, value + 1))}
          data-testid={`${testID}-plus`}
          className="grid h-9 w-9 place-items-center rounded-full border border-contour hover:border-ink">
          <PlusIcon size={16} />
        </button>
      </div>
    </div>
  );
}
