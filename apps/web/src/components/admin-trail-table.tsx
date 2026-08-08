"use client";

import { formatKmValue } from "@epa/core";
import Link from "next/link";
import { useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { EffortBadge } from "@/components/effort-badge";
import { EmptyState } from "@/components/empty-state";
import {
  deleteTrail,
  setTrailVisibility,
  updateTrailDescription,
  type AdminTrail,
} from "@/lib/admin-api";
import { t } from "@/lib/i18n";
import { BUTTON_SMALL_CLASS, INPUT_CLASS, LIST_CLASS } from "@/lib/ui-classes";

type Pending =
  | { kind: "delete"; trail: AdminTrail }
  | { kind: "unpublish"; trail: AdminTrail };

interface AdminTrailTableProps {
  trails: AdminTrail[];
  query: string;
  onChanged: (message: string, isError?: boolean) => void;
  onReload: () => void;
}

/** Liste des contenus : description, visibilité, suppression. */
export function AdminTrailTable({
  trails,
  query,
  onChanged,
  onReload,
}: AdminTrailTableProps) {
  const [editing, setEditing] = useState<AdminTrail | null>(null);
  const [description, setDescription] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);

  // La description vient de la liste elle-même : la fiche publique ne convient
  // pas ici, elle répond 404 dès qu'un contenu est dépublié — l'éditeur
  // s'ouvrirait vide et « Enregistrer » écraserait le texte existant.
  const startEdit = (trail: AdminTrail) => {
    setEditing(trail);
    setDescription(trail.description);
  };

  const cancelEdit = () => setEditing(null);

  const saveDescription = async () => {
    if (!editing) return;
    const ok = await updateTrailDescription(editing.id, description);
    onChanged(
      ok
        ? t("admin.trails.updated", { name: editing.name })
        : t("admin.trails.updateError"),
      !ok,
    );
    cancelEdit();
    if (ok) onReload();
  };

  const republish = async (trail: AdminTrail) => {
    const ok = await setTrailVisibility(trail.id, "public");
    onChanged(
      ok
        ? t("admin.trails.republished", { name: trail.name })
        : t("admin.trails.visibilityError"),
      !ok,
    );
    if (ok) onReload();
  };

  const confirmPending = async () => {
    if (!pending) return;
    setBusy(true);
    const { kind, trail } = pending;
    const ok =
      kind === "delete"
        ? await deleteTrail(trail.id)
        : await setTrailVisibility(trail.id, "private");
    setBusy(false);
    setPending(null);
    if (kind === "delete") {
      onChanged(
        ok
          ? t("admin.trails.deleted", { name: trail.name })
          : t("admin.trails.deleteError"),
        !ok,
      );
    } else {
      onChanged(
        ok
          ? t("admin.trails.unpublished", { name: trail.name })
          : t("admin.trails.visibilityError"),
        !ok,
      );
    }
    if (ok) onReload();
  };

  if (trails.length === 0) {
    return (
      <EmptyState
        message={
          query ? t("admin.trails.emptySearch", { query }) : t("admin.trails.empty")
        }
      />
    );
  }

  return (
    <div>
      <ul className={LIST_CLASS}>
        {trails.map((trail) => (
          <li key={trail.id} className="px-4 py-3 text-sm">
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/sentiers/${trail.slug}`}
                    className="font-medium hover:text-blaze">
                    {trail.name}
                  </Link>
                  {trail.effortLevel != null && <EffortBadge level={trail.effortLevel} />}
                  {trail.visibility === "private" && (
                    <span className="rounded-full bg-paper-sunken px-2 py-0.5 text-xs font-medium text-ink-soft">
                      {t("admin.trails.badgePrivate")}
                    </span>
                  )}
                  {trail.enrichmentStatus === "failed" && (
                    <span className="rounded-full bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning">
                      {t("admin.trails.badgeEnrichmentFailed")}
                    </span>
                  )}
                  {trail.openReportsCount > 0 && (
                    <span className="rounded-full bg-blaze/10 px-2 py-0.5 text-xs font-medium text-blaze">
                      {t("admin.trails.reportsBadge", {
                        count: trail.openReportsCount,
                      })}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-ink-faint">
                  {formatKmValue(trail.lengthM)} {t("trails.km")}
                  {trail.ascentM != null && ` · +${trail.ascentM} m`}
                  {trail.ownerDisplayName || trail.ownerEmail
                    ? ` · ${t("admin.trails.owner", {
                        name: trail.ownerDisplayName || trail.ownerEmail,
                      })}`
                    : ""}
                </p>
              </div>

              <div className="flex shrink-0 flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => startEdit(trail)}
                  className={BUTTON_SMALL_CLASS}>
                  {t("admin.trails.describe")}
                </button>
                {trail.visibility === "public" ? (
                  <button
                    type="button"
                    onClick={() => setPending({ kind: "unpublish", trail })}
                    className={BUTTON_SMALL_CLASS}>
                    {t("admin.trails.unpublish")}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void republish(trail)}
                    className={BUTTON_SMALL_CLASS}>
                    {t("admin.trails.republish")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPending({ kind: "delete", trail })}
                  className="rounded-full border border-blaze px-3 py-1 text-xs font-medium text-blaze transition-colors hover:bg-blaze hover:text-white">
                  {t("admin.trails.delete")}
                </button>
              </div>
            </div>

            {editing?.id === trail.id && (
              <div className="mt-3 rounded-xl border border-contour bg-paper p-3">
                <textarea
                  autoFocus
                  className={`${INPUT_CLASS} min-h-20 resize-y bg-paper`}
                  placeholder={t("admin.trails.descriptionPlaceholder")}
                  aria-label={t("admin.trails.descriptionPlaceholder")}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
                <div className="mt-2 flex gap-3">
                  <button
                    type="button"
                    onClick={() => void saveDescription()}
                    className="rounded-full bg-ink px-4 py-1.5 text-xs font-semibold text-paper-raised disabled:opacity-50">
                    {t("admin.trails.save")}
                  </button>
                  <button
                    type="button"
                    onClick={cancelEdit}
                    className="text-xs text-ink-faint underline-offset-4 hover:underline">
                    {t("admin.trails.cancel")}
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>

      {pending?.kind === "delete" && (
        <ConfirmDialog
          danger
          title={t("admin.trails.deleteTitle")}
          message={t("admin.trails.deleteMessage", { name: pending.trail.name })}
          confirmLabel={t("admin.trails.deleteConfirm")}
          busy={busy}
          onConfirm={() => void confirmPending()}
          onCancel={() => setPending(null)}
        />
      )}
      {pending?.kind === "unpublish" && (
        <ConfirmDialog
          title={t("admin.trails.unpublishTitle")}
          message={t("admin.trails.unpublishMessage", { name: pending.trail.name })}
          confirmLabel={t("admin.trails.unpublishConfirm")}
          busy={busy}
          onConfirm={() => void confirmPending()}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  );
}
