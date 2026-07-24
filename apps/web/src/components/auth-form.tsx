"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { t } from "@/lib/i18n";
import { ERROR_MESSAGES, useSession } from "@/lib/web-session";

/** Formulaire partagé connexion / inscription. */
export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const { login, register, errorCode, clearError } = useSession();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [busy, setBusy] = useState(false);

  // errorCode est global au store : on le purge à l'arrivée sur le formulaire
  // (et au basculement connexion ⇄ inscription) pour ne pas hériter d'une
  // erreur de l'autre écran.
  useEffect(() => {
    clearError();
  }, [mode, clearError]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const ok =
      mode === "login"
        ? await login(email.trim(), password)
        : await register(email.trim(), password, displayName.trim());
    setBusy(false);
    if (ok) {
      // L'inscription n'ouvre plus la session : on passe par la vérification
      // d'email avant d'atteindre le catalogue.
      router.push(mode === "register" ? "/verifier-email" : "/sentiers");
      return;
    }
    // Login refusé pour email non vérifié : on redirige vers la vérification
    // (le store a mémorisé l'email dans pendingEmail).
    if (
      mode === "login" &&
      useSession.getState().errorCode === "email_not_verified"
    ) {
      router.push("/verifier-email");
    }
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
            {mode === "login" ? t("auth.loginTitle") : t("auth.register")}
          </h1>
        </div>

        <div className="mt-6 flex flex-col gap-3">
          {mode === "register" && (
            <input
              className={inputClass}
              placeholder={t("auth.displayName")}
              aria-label={t("auth.displayName")}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              autoComplete="name"
            />
          )}
          <input
            className={inputClass}
            type="email"
            required
            placeholder={t("auth.email")}
            aria-label={t("auth.email")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
          <input
            className={inputClass}
            type="password"
            required
            placeholder={t("auth.password")}
            aria-label={t("auth.password")}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
          />
          {mode === "register" && (
            <p className="text-xs text-ink-faint">{t("auth.passwordHint")}.</p>
          )}
        </div>

        {/* Acceptation explicite des CGU : preuve de consentement (RGPD art. 7)
            et engagement sur les règles de contenu, comme dans l'app mobile. */}
        {mode === "register" && (
          <label className="mt-4 flex items-start gap-2 text-sm text-ink-soft">
            <input
              type="checkbox"
              checked={termsAccepted}
              onChange={(e) => setTermsAccepted(e.target.checked)}
              className="mt-1 accent-blaze"
              aria-label={`${t("auth.termsAccept")} ${t("auth.termsLink")}`}
            />
            <span>
              {t("auth.termsAccept")}{" "}
              <Link
                href="/cgu"
                target="_blank"
                className="text-blaze underline underline-offset-4">
                {t("auth.termsLink")}
              </Link>
            </span>
          </label>
        )}

        {errorCode && (
          <p className="mt-4 text-sm font-medium text-blaze">
            {ERROR_MESSAGES[errorCode] ?? ERROR_MESSAGES.unknown}
          </p>
        )}

        <button
          type="submit"
          disabled={busy || !email || !password || (mode === "register" && !termsAccepted)}
          className="mt-6 w-full rounded-full bg-blaze py-2.5 font-semibold text-white transition-opacity disabled:opacity-50">
          {busy
            ? "…"
            : mode === "login"
              ? t("auth.login")
              : t("auth.register")}
        </button>

        <p className="mt-5 text-center text-sm text-ink-soft">
          {mode === "login" ? (
            <>
              {t("auth.noAccount")}{" "}
              <Link href="/inscription" className="text-blaze underline underline-offset-4">
                {t("auth.register")}
              </Link>
            </>
          ) : (
            <>
              {t("auth.haveAccount")}{" "}
              <Link href="/connexion" className="text-blaze underline underline-offset-4">
                {t("auth.login")}
              </Link>
            </>
          )}
        </p>
      </form>
    </main>
  );
}
