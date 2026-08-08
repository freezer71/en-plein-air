"use client";

import { useEffect, useId, useRef, useState } from "react";

import { t } from "@/lib/i18n";
import {
  BUTTON_GHOST_CLASS,
  BUTTON_PRIMARY_CLASS,
  INPUT_CLASS,
} from "@/lib/ui-classes";

export interface ConfirmDialogProps {
  title: string;
  /** Conséquence exacte de l'action, pas une paraphrase du titre. */
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  /** Action destructrice : encadrement et bouton en rouge balisage. */
  danger?: boolean;
  /**
   * Confirmation forte : chaîne à retaper à l'identique. Sert quand le risque
   * n'est pas de cliquer par erreur mais de se tromper de cible (l'email du
   * compte visé, par exemple).
   */
  confirmWord?: string;
  confirmWordLabel?: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Boîte de confirmation modale, extraite de la suppression de compte.
 *
 * À monter seulement quand une action est en attente ({pending && <Dialog/>}) :
 * son état interne (mot saisi) se réinitialise alors au démontage, sans prop
 * « open » à gérer.
 */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger = false,
  confirmWord,
  confirmWordLabel,
  busy = false,
  error,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const [typed, setTyped] = useState("");

  // onCancel passe par une ref : sans cela, un callback non mémoïsé chez
  // l'appelant réabonnerait l'écouteur à chaque frappe dans le champ.
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) cancelRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy]);

  const canConfirm = !busy && (confirmWord === undefined || typed === confirmWord);
  const borderClass = danger ? "border-blaze/40" : "border-contour";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={() => {
        if (!busy) onCancel();
      }}>
      <div
        className={`w-full max-w-md rounded-2xl border ${borderClass} bg-paper-raised p-6 shadow-xl`}
        onClick={(e) => e.stopPropagation()}>
        <h2
          id={titleId}
          className={`font-display text-xl font-semibold ${danger ? "text-blaze" : ""}`}>
          {title}
        </h2>
        <p className="mt-2 text-sm text-ink-soft">{message}</p>

        {confirmWord !== undefined && (
          <label className="mt-5 block text-sm text-ink-soft">
            {confirmWordLabel}
            <input
              autoFocus
              className={`${INPUT_CLASS} mt-2`}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              aria-label={confirmWordLabel}
            />
          </label>
        )}

        {error && <p className="mt-3 text-sm font-medium text-blaze">{error}</p>}

        <div className="mt-5 flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            autoFocus={confirmWord === undefined}
            className={BUTTON_GHOST_CLASS}>
            {cancelLabel ?? t("dialog.cancel")}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={!canConfirm}
            className={BUTTON_PRIMARY_CLASS}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
