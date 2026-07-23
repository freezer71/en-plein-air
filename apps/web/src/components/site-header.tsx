"use client";

import Link from "next/link";
import { useEffect } from "react";

import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { t } from "@/lib/i18n";
import { useSession } from "@/lib/web-session";

/** En-tête commun : logo montagne + navigation + état de session. */
export function SiteHeader() {
  const { status, user, bootstrap, logout } = useSession();

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  return (
    <header className="sticky top-0 z-40 border-b border-contour bg-paper/90 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-6 px-6">
        <Link href="/" className="flex items-center gap-3">
          <BrandLogo size={32} />
          <span className="font-display text-xl font-semibold tracking-tight">
            {t("app.name")}
          </span>
        </Link>

        <nav className="ml-auto flex items-center gap-5 text-sm">
          <Link href="/sentiers" className="hover:text-blaze">
            {t("nav.trails")}
          </Link>
          {status === "signedIn" && (
            <Link href="/favoris" className="hover:text-blaze">
              {t("nav.favorites")}
            </Link>
          )}
          {status === "signedIn" && (
            <Link href="/mes-traces" className="hover:text-blaze">
              {t("nav.myTrails")}
            </Link>
          )}
          {status === "signedIn" && (
            <Link href="/trips" className="hover:text-blaze">
              {t("nav.trips")}
            </Link>
          )}
          {user?.role === "admin" && (
            <Link
              href="/admin"
              className="rounded-full border border-blaze px-3 py-1 text-blaze hover:bg-blaze hover:text-paper-raised">
              {t("nav.admin")}
            </Link>
          )}
          {status === "signedIn" && user ? (
            <span className="flex items-center gap-3">
              <Link
                href="/compte"
                className="hidden text-ink-soft underline-offset-4 hover:text-blaze hover:underline sm:inline">
                {user.displayName || user.email}
              </Link>
              <button
                onClick={logout}
                className="text-ink-faint underline-offset-4 hover:underline">
                {t("auth.logoutShort")}
              </button>
            </span>
          ) : (
            <Link
              href="/connexion"
              className="rounded-full bg-ink px-4 py-1.5 text-paper-raised transition-colors hover:bg-blaze">
              {t("auth.loginTitle")}
            </Link>
          )}
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
