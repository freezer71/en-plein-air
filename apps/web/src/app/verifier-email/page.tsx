"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { t } from "@/lib/i18n";
import { ERROR_MESSAGES, useSession } from "@/lib/web-session";

/**
 * Vérification d'email : l'inscription ne délivre plus de tokens tant que
 * l'email n'est pas confirmé par un code à 6 chiffres. L'email cible vit en
 * mémoire dans le store (`pendingEmail`), posé par l'inscription ou par un
 * login refusé pour email non vérifié.
 */
export default function VerifierEmailPage() {
  const router = useRouter();
  const { pendingEmail, verifyEmail, resendVerification, errorCode, clearError } =
    useSession();

  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState(false);

  // On repart d'une erreur propre (ex. « email_not_verified » hérité du login).
  useEffect(() => {
    clearError();
  }, [clearError]);

  const email = pendingEmail;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    setBusy(true);
    setResent(false);
    const ok = await verifyEmail(email, code.trim());
    setBusy(false);
    if (ok) router.push("/sentiers");
  };

  const resend = async () => {
    if (!email) return;
    setResent(false);
    clearError();
    const ok = await resendVerification(email);
    if (ok) setResent(true);
  };

  const inputClass =
    "w-full rounded-xl border border-contour bg-paper-raised px-4 py-2.5 text-sm outline-none placeholder:text-ink-faint focus:border-blaze";

  return (
    <main className="bg-contours flex flex-1 items-center justify-center px-6 py-16">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-2xl border border-contour bg-paper-raised p-8 shadow-md">
        <div className="flex items-center gap-3">
          <span className="gr-blaze" aria-hidden />
          <h1 className="font-display text-2xl font-semibold">
            {t("verifyEmail.title")}
          </h1>
        </div>

        <p className="mt-4 text-sm text-ink-soft">
          {email
            ? t("verifyEmail.instructions", { email })
            : t("verifyEmail.instructionsNoEmail")}
        </p>

        <div className="mt-6">
          <input
            className={`${inputClass} text-center tracking-[0.4em]`}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            required
            placeholder={t("verifyEmail.code")}
            aria-label={t("verifyEmail.code")}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          />
        </div>

        {errorCode && (
          <p className="mt-4 text-sm font-medium text-blaze">
            {ERROR_MESSAGES[errorCode] ?? ERROR_MESSAGES.unknown}
          </p>
        )}

        {resent && (
          <p className="mt-4 text-sm font-medium text-success">
            {t("verifyEmail.resent")}
          </p>
        )}

        <button
          type="submit"
          disabled={busy || !email || code.length === 0}
          className="mt-6 w-full rounded-full bg-blaze py-2.5 font-semibold text-white transition-opacity disabled:opacity-50">
          {busy ? "…" : t("verifyEmail.submit")}
        </button>

        <button
          type="button"
          onClick={resend}
          disabled={!email}
          className="mt-4 w-full text-center text-sm text-blaze underline underline-offset-4 disabled:opacity-50">
          {t("verifyEmail.resend")}
        </button>

        <p className="mt-5 text-center text-xs text-ink-faint">
          {t("verifyEmail.checkSpam")}
        </p>
      </form>
    </main>
  );
}
