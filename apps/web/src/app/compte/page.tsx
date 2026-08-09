"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { t } from "@/lib/i18n";
import {
  BUTTON_DANGER_CLASS,
  BUTTON_PRIMARY_CLASS,
  CARD_CLASS,
  INPUT_CLASS,
} from "@/lib/ui-classes";
import { ERROR_MESSAGES, useSession, type SessionUser } from "@/lib/web-session";

/**
 * Gestion du compte : nom d'affichage, changement de mot de passe (masqué pour
 * les comptes OAuth sans mot de passe) et suppression du compte (effacement
 * RGPD). Garde d'auth côté client, comme /favoris et /mes-traces.
 */
export default function ComptePage() {
  const status = useSession((s) => s.status);
  const user = useSession((s) => s.user);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12">
      <h1 className="font-display text-4xl font-semibold tracking-tight">
        {t("account.title")}
      </h1>

      {status === "signedOut" && (
        <p className="mt-16 text-center text-ink-soft">
          <Link href="/connexion" className="text-blaze underline underline-offset-4">
            Connectez-vous
          </Link>{" "}
          pour gérer votre compte.
        </p>
      )}

      {status === "signedIn" && user && (
        <div className="mt-8 flex max-w-xl flex-col gap-8">
          <InfoSection user={user} />
          {user.hasPassword && <PasswordSection />}
          <DangerSection />
        </div>
      )}
    </main>
  );
}

const inputClass = INPUT_CLASS;
const sectionClass = CARD_CLASS;
const buttonClass = BUTTON_PRIMARY_CLASS;

/** Traduit un code d'erreur serveur (posé dans le store) en message FR. */
function errorMessage(): string {
  const code = useSession.getState().errorCode ?? "unknown";
  return ERROR_MESSAGES[code] ?? ERROR_MESSAGES.unknown;
}

function InfoSection({ user }: { user: SessionUser }) {
  const updateDisplayName = useSession((s) => s.updateDisplayName);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(false);
    const ok = await updateDisplayName(displayName.trim());
    setBusy(false);
    if (ok) {
      setSuccess(true);
      return;
    }
    setError(errorMessage());
  };

  return (
    <section className={sectionClass}>
      <h2 className="font-display text-xl font-semibold">{t("account.infoSection")}</h2>
      <p className="mt-1 text-sm text-ink-soft">{t("account.infoDescription")}</p>

      <form onSubmit={submit} className="mt-5 flex flex-col gap-3">
        <input
          className={inputClass}
          type="email"
          value={user.email}
          disabled
          aria-label={t("auth.email")}
        />
        {/* Pseudo, pas identité civile : autoComplete="nickname" pour que le
            navigateur ne propose pas le nom réel. */}
        <input
          className={inputClass}
          placeholder={t("account.displayName")}
          aria-label={t("account.displayName")}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          autoComplete="nickname"
        />

        {error && <p className="text-sm font-medium text-blaze">{error}</p>}
        {success && (
          <p className="text-sm font-medium text-success">{t("account.saved")}</p>
        )}

        <button
          type="submit"
          disabled={busy || !displayName.trim()}
          className={`${buttonClass} self-start`}>
          {busy ? "…" : t("account.save")}
        </button>
      </form>
    </section>
  );
}

function PasswordSection() {
  const changePassword = useSession((s) => s.changePassword);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);
    if (newPassword !== confirmPassword) {
      setError(t("account.passwordMismatch"));
      return;
    }
    if (newPassword.length < 12) {
      setError(ERROR_MESSAGES.weak_password ?? ERROR_MESSAGES.unknown);
      return;
    }
    setBusy(true);
    const ok = await changePassword(currentPassword, newPassword);
    setBusy(false);
    if (ok) {
      setSuccess(true);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      return;
    }
    setError(errorMessage());
  };

  return (
    <section className={sectionClass}>
      <h2 className="font-display text-xl font-semibold">
        {t("account.passwordSection")}
      </h2>
      <p className="mt-1 text-sm text-ink-soft">{t("account.passwordDescription")}</p>

      <form onSubmit={submit} className="mt-5 flex flex-col gap-3">
        <input
          className={inputClass}
          type="password"
          required
          placeholder={t("account.currentPassword")}
          aria-label={t("account.currentPassword")}
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          autoComplete="current-password"
        />
        <input
          className={inputClass}
          type="password"
          required
          placeholder={t("account.newPassword")}
          aria-label={t("account.newPassword")}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          autoComplete="new-password"
        />
        <input
          className={inputClass}
          type="password"
          required
          placeholder={t("account.confirmPassword")}
          aria-label={t("account.confirmPassword")}
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          autoComplete="new-password"
        />

        {error && <p className="text-sm font-medium text-blaze">{error}</p>}
        {success && (
          <p className="text-sm font-medium text-success">
            {t("account.passwordChanged")}
          </p>
        )}

        <button
          type="submit"
          disabled={busy || !currentPassword || !newPassword || !confirmPassword}
          className={`${buttonClass} self-start`}>
          {busy ? "…" : t("account.save")}
        </button>
      </form>
    </section>
  );
}

function DangerSection() {
  const router = useRouter();
  const deleteAccount = useSession((s) => s.deleteAccount);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openModal = () => {
    setError(null);
    setOpen(true);
  };
  const close = () => {
    if (busy) return;
    setOpen(false);
    setError(null);
  };

  const onDelete = async () => {
    setBusy(true);
    setError(null);
    const ok = await deleteAccount();
    setBusy(false);
    if (ok) {
      router.push("/");
      return;
    }
    setError(errorMessage());
  };

  return (
    <section className="rounded-2xl border border-blaze/40 bg-paper-raised p-6">
      <h2 className="font-display text-xl font-semibold text-blaze">
        {t("account.dangerSection")}
      </h2>
      <p className="mt-1 text-sm text-ink-soft">{t("account.deleteWarning")}</p>

      <button type="button" onClick={openModal} className={`mt-4 ${BUTTON_DANGER_CLASS}`}>
        {t("account.delete")}
      </button>

      {open && (
        <ConfirmDialog
          danger
          title={t("account.delete")}
          message={t("account.deleteWarning")}
          confirmWord={t("account.deleteConfirmWord")}
          confirmWordLabel={t("account.deleteConfirmLabel")}
          confirmLabel={busy ? t("account.deleting") : t("account.deleteConfirm")}
          cancelLabel={t("account.cancel")}
          busy={busy}
          error={error}
          onConfirm={() => void onDelete()}
          onCancel={close}
        />
      )}
    </section>
  );
}
