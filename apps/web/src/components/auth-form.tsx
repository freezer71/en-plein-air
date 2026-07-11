"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ERROR_MESSAGES, useSession } from "@/lib/web-session";

/** Formulaire partagé connexion / inscription. */
export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const { login, register, errorCode } = useSession();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const ok =
      mode === "login"
        ? await login(email.trim(), password)
        : await register(email.trim(), password, displayName.trim());
    setBusy(false);
    if (ok) router.push("/sentiers");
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
            {mode === "login" ? "Connexion" : "Créer un compte"}
          </h1>
        </div>

        <div className="mt-6 flex flex-col gap-3">
          {mode === "register" && (
            <input
              className={inputClass}
              placeholder="Prénom ou pseudo"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              autoComplete="name"
            />
          )}
          <input
            className={inputClass}
            type="email"
            required
            placeholder="Adresse email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
          <input
            className={inputClass}
            type="password"
            required
            placeholder="Mot de passe"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
          />
          {mode === "register" && (
            <p className="text-xs text-ink-faint">12 caractères minimum.</p>
          )}
        </div>

        {errorCode && (
          <p className="mt-4 text-sm font-medium text-blaze">
            {ERROR_MESSAGES[errorCode] ?? ERROR_MESSAGES.unknown}
          </p>
        )}

        <button
          type="submit"
          disabled={busy || !email || !password}
          className="mt-6 w-full rounded-full bg-blaze py-2.5 font-semibold text-white transition-opacity disabled:opacity-50">
          {busy
            ? "…"
            : mode === "login"
              ? "Se connecter"
              : "Créer un compte"}
        </button>

        <p className="mt-5 text-center text-sm text-ink-soft">
          {mode === "login" ? (
            <>
              Pas encore de compte ?{" "}
              <Link href="/inscription" className="text-blaze underline underline-offset-4">
                Créer un compte
              </Link>
            </>
          ) : (
            <>
              Déjà un compte ?{" "}
              <Link href="/connexion" className="text-blaze underline underline-offset-4">
                Se connecter
              </Link>
            </>
          )}
        </p>
      </form>
    </main>
  );
}
