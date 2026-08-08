"use client";

import { useCallback } from "react";

import { StatCard } from "@/components/stat-card";
import { fetchStats } from "@/lib/admin-api";
import { t } from "@/lib/i18n";
import { useAdminResource } from "@/lib/use-admin-resource";

/** Tableau de bord : les chiffres clés, et l'accès aux sections qui agissent. */
export default function AdminDashboardPage() {
  const load = useCallback(() => fetchStats(), []);
  const { data: stats, state, reload } = useAdminResource(load);

  return (
    <section>
      <h1 className="font-display text-3xl font-semibold tracking-tight">
        {t("admin.dashboard.title")}
      </h1>
      <p className="mt-1 text-sm text-ink-soft">{t("admin.dashboard.subtitle")}</p>

      {state === "error" && (
        <div className="mt-8 rounded-2xl border border-blaze bg-paper-raised p-6">
          <p className="text-sm font-medium text-blaze">{t("admin.dashboard.error")}</p>
          <button
            type="button"
            onClick={reload}
            className="mt-3 rounded-full border border-contour px-4 py-1.5 text-sm font-medium text-ink-soft transition-colors hover:border-ink">
            {t("errorScreen.retry")}
          </button>
        </div>
      )}

      {state === "loading" && !stats && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* Squelettes aux dimensions des cartes : pas de saut de mise en page. */}
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-paper-sunken" />
          ))}
        </div>
      )}

      {stats && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label={t("admin.dashboard.openReports")}
            value={stats.reports.open}
            hint={t("admin.dashboard.openReportsHint")}
            href="/admin/signalements"
            alert
          />
          <StatCard
            label={t("admin.dashboard.trails")}
            value={stats.trails.catalogue}
            hint={t("admin.dashboard.trailsHint")}
            href="/admin/sentiers"
          />
          <StatCard
            label={t("admin.dashboard.publishedTrails")}
            value={stats.trails.userPublished}
            hint={t("admin.dashboard.publishedTrailsHint")}
            href="/admin/sentiers"
          />
          <StatCard
            label={t("admin.dashboard.privateTrails")}
            value={stats.trails.userPrivate}
            hint={t("admin.dashboard.privateTrailsHint")}
          />
          <StatCard
            label={t("admin.dashboard.users")}
            value={stats.users.total}
            hint={t("admin.dashboard.usersHint", { count: stats.users.admins })}
            href="/admin/utilisateurs"
          />
          <StatCard
            label={t("admin.dashboard.verifiedUsers")}
            value={stats.users.verified}
          />
          <StatCard
            label={t("admin.dashboard.newUsers")}
            value={stats.users.signups30d}
            hint={t("admin.dashboard.newUsersHint")}
          />
          <StatCard label={t("admin.dashboard.trips")} value={stats.trips.total} />
          <StatCard
            label={t("admin.dashboard.enrichmentFailed")}
            value={stats.trails.enrichmentFailed}
            hint={t("admin.dashboard.enrichmentFailedHint")}
            alert
          />
        </div>
      )}
    </section>
  );
}
