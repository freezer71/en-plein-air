"use client";

import { useCallback, useState } from "react";

import { AdminNotice, type NoticeTone } from "@/components/admin-notice";
import { AdminReportList } from "@/components/admin-report-list";
import { OffsetPager } from "@/components/offset-pager";
import { ADMIN_PAGE_SIZE, fetchReports, type ReportStatus } from "@/lib/admin-api";
import { t } from "@/lib/i18n";
import { useAdminResource } from "@/lib/use-admin-resource";

const FILTERS: { value: ReportStatus; key: string }[] = [
  { value: "open", key: "filterOpen" },
  { value: "resolved", key: "filterResolved" },
  { value: "rejected", key: "filterRejected" },
  { value: "all", key: "filterAll" },
];

/** File de modération : filtres par état et pagination. */
export default function AdminReportsPage() {
  const [status, setStatus] = useState<ReportStatus>("open");
  const [offset, setOffset] = useState(0);
  const [notice, setNotice] = useState<{ text: string; tone: NoticeTone } | null>(null);

  const load = useCallback(() => fetchReports(status, offset), [status, offset]);
  const { data, state, reload } = useAdminResource(load);

  const reports = data?.items ?? [];

  return (
    <section>
      <h1 className="font-display text-3xl font-semibold tracking-tight">
        {t("admin.reports.title")}
      </h1>
      <p className="mt-1 max-w-2xl text-sm text-ink-soft">
        {t("admin.reports.subtitle")}
      </p>

      <div className="mt-6">
        {notice && (
          <AdminNotice
            message={notice.text}
            tone={notice.tone}
            onDismiss={() => setNotice(null)}
          />
        )}
      </div>

      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label={t("admin.reports.filterLabel")}>
        {FILTERS.map(({ value, key }) => (
          <button
            key={value}
            type="button"
            aria-pressed={status === value}
            onClick={() => {
              setStatus(value);
              setOffset(0);
            }}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              status === value
                ? "border-ink bg-ink text-paper-raised"
                : "border-contour bg-paper-raised text-ink-soft hover:border-ink-faint"
            }`}>
            {t(`admin.reports.${key}`)}
          </button>
        ))}
      </div>

      <p className="mt-4 text-sm text-ink-soft">
        {state === "error"
          ? t("admin.common.loadError")
          : t("admin.reports.count", { count: reports.length })}
      </p>

      <div className="mt-3">
        {state === "loading" && !data ? (
          <div className="h-40 animate-pulse rounded-2xl bg-paper-sunken" />
        ) : (
          <AdminReportList
            reports={reports}
            filtered={status !== "open"}
            onChanged={(text, isError) =>
              setNotice({ text, tone: isError ? "error" : "info" })
            }
            onReload={() => {
              // Dernier signalement d'une page clos : on recule d'une page
              // plutôt que d'afficher une liste vide.
              if (reports.length === 1 && offset > 0) {
                setOffset((o) => Math.max(0, o - ADMIN_PAGE_SIZE));
                return;
              }
              reload();
            }}
          />
        )}
      </div>

      <OffsetPager
        offset={offset}
        pageSize={ADMIN_PAGE_SIZE}
        hasNext={data?.nextOffset != null}
        onChange={setOffset}
      />
    </section>
  );
}
