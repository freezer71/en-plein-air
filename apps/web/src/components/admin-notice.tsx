"use client";

import { CloseIcon } from "@/components/icons";
import { t } from "@/lib/i18n";

export type NoticeTone = "info" | "error";

/**
 * Bandeau de retour après une action (« sentier supprimé », « clôture
 * impossible »). Volontairement simple : un système de notifications flottantes
 * serait de la sur-conception pour une console consultée à deux mains.
 */
export function AdminNotice({
  message,
  tone = "info",
  onDismiss,
}: {
  message: string;
  tone?: NoticeTone;
  onDismiss: () => void;
}) {
  const toneClass =
    tone === "error" ? "border-blaze text-blaze" : "border-contour text-ink";
  return (
    <div
      role="status"
      className={`mb-6 flex items-start gap-3 rounded-xl border bg-paper-raised px-4 py-3 text-sm ${toneClass}`}>
      <p className="flex-1">{message}</p>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={t("admin.common.dismiss")}
        className="text-ink-faint transition-colors hover:text-ink">
        <CloseIcon size={16} />
      </button>
    </div>
  );
}
