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
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-4 px-4 sm:gap-6 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-3">
          <BrandLogo size={32} />
          {/* Une seule ligne ; sur très petit écran, seul le logo reste visible
              (le nom reste lu par les lecteurs d'écran). */}
          <span className="whitespace-nowrap font-display text-xl font-semibold tracking-tight max-[400px]:sr-only">
            {t("app.name")}
          </span>
        </Link>

        <nav className="ml-auto flex items-center gap-4 text-sm sm:gap-5">
          <Link href="/sentiers" className="inline-flex min-h-11 items-center hover:text-blaze">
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
              className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full bg-ink px-4 text-paper-raised transition-colors hover:bg-blaze">
              {t("auth.loginTitle")}
            </Link>
          )}
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
