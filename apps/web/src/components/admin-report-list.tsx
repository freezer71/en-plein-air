"use client";

import Link from "next/link";
import { useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { closeReport, deleteTrail, type TrailReport } from "@/lib/admin-api";
import { formatDateFr } from "@/lib/format";
import { t } from "@/lib/i18n";
import { BUTTON_SMALL_CLASS, LIST_CLASS } from "@/lib/ui-classes";

const STATUS_CLASS: Record<string, string> = {
  open: "bg-blaze/10 text-blaze",
  resolved: "bg-success/10 text-success",
  rejected: "bg-paper-sunken text-ink-soft",
};

const STATUS_LABEL: Record<string, string> = {
  open: "admin.reports.statusOpen",
  resolved: "admin.reports.statusResolved",
  rejected: "admin.reports.statusRejected",
};

interface AdminReportListProps {
  reports: TrailReport[];
  filtered: boolean;
  onChanged: (message: string, isError?: boolean) => void;
  onReload: () => void;
}

/** File de modération : clore un signalement, ou supprimer le contenu visé. */
export function AdminReportList({
  reports,
  filtered,
  onChanged,
  onReload,
}: AdminReportListProps) {
  const [pending, setPending] = useState<TrailReport | null>(null);
  const [busy, setBusy] = useState(false);

  const close = async (report: TrailReport, status: "resolved" | "rejected") => {
    const ok = await closeReport(report.id, status);
    onChanged(
      ok
        ? status === "resolved"
          ? t("admin.reports.resolvedDone")
          : t("admin.reports.rejectedDone")
        : t("admin.reports.closeError"),
      !ok,
    );
    if (ok) onReload();
  };

  // Supprimer le contenu puis clore : deux appels distincts, tous deux
  // vérifiés. Si la clôture échoue après une suppression réussie, on le dit —
  // laisser croire que tout s'est bien passé ferait manquer un signalement.
  const removeTrail = async () => {
    if (!pending) return;
    setBusy(true);
    const removed = await deleteTrail(pending.trailId);
    if (!removed) {
      setBusy(false);
      setPending(null);
      onChanged(t("admin.reports.removeError"), true);
      return;
    }
    const closed = await closeReport(pending.id, "resolved");
    setBusy(false);
    const name = pending.trailName;
    setPending(null);
    onChanged(
      closed
        ? t("admin.reports.removed", { name })
        : t("admin.reports.removedButNotClosed"),
      !closed,
    );
    onReload();
  };

  if (reports.length === 0) {
    return (
      <EmptyState
        message={filtered ? t("admin.reports.emptyFiltered") : t("admin.reports.empty")}
      />
    );
  }

  return (
    <div>
      <ul className={LIST_CLASS}>
        {reports.map((report) => (
          <li
            key={report.id}
            className="flex flex-wrap items-start gap-3 px-4 py-3 text-sm">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                {report.trailDeleted ? (
                  <span className="font-medium text-ink-soft">
                    {report.trailName} ({t("admin.reports.trailDeleted")})
                  </span>
                ) : (
                  <Link
                    href={`/sentiers/${report.trailSlug}`}
                    className="font-medium hover:text-blaze">
                    {report.trailName}
                  </Link>
                )}
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                    STATUS_CLASS[report.status] ?? STATUS_CLASS.rejected
                  }`}>
                  {t(STATUS_LABEL[report.status] ?? "admin.reports.statusRejected")}
                </span>
              </div>

              <p className="mt-0.5 text-xs text-ink-soft">
                {t(`report.reasons.${report.reason}`)}
                {" · "}
                {t("admin.reports.reportedAt", { date: formatDateFr(report.createdAt) })}
                {!report.reporterId && ` · ${t("admin.reports.anonymous")}`}
                {report.resolvedAt &&
                  ` · ${t("admin.reports.closedAt", {
                    date: formatDateFr(report.resolvedAt),
                  })}`}
              </p>

              {report.comment && (
                <p className="mt-1 italic text-ink-soft">« {report.comment} »</p>
              )}
            </div>

            {report.status === "open" && (
              <div className="flex shrink-0 flex-wrap gap-2">
                {!report.trailDeleted && (
                  <button
                    type="button"
                    onClick={() => setPending(report)}
                    className="rounded-full border border-blaze px-3 py-1 text-xs font-medium text-blaze transition-colors hover:bg-blaze hover:text-white">
                    {t("admin.reports.removeTrail")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void close(report, "resolved")}
                  className={BUTTON_SMALL_CLASS}>
                  {t("admin.reports.resolve")}
                </button>
                <button
                  type="button"
                  onClick={() => void close(report, "rejected")}
                  className={BUTTON_SMALL_CLASS}>
                  {t("admin.reports.reject")}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>

      {pending && (
        <ConfirmDialog
          danger
          title={t("admin.reports.removeTrailTitle")}
          message={t("admin.reports.removeTrailMessage", { name: pending.trailName })}
          confirmLabel={t("admin.reports.removeTrailConfirm")}
          busy={busy}
          onConfirm={() => void removeTrail()}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  );
}
