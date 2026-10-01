import type { Metadata } from "next";
import Link from "next/link";

import { t } from "@/lib/i18n";

export const metadata: Metadata = {
  title: `${t("notFound.title")} — ${t("app.name")}`,
};

/** 404 du site (le noindex est ajouté par Next sur les réponses 404). */
export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center">
      <h1 className="font-display text-4xl font-semibold tracking-tight">
        {t("notFound.title")}
      </h1>
      <p className="mt-3 max-w-md text-ink-soft">{t("notFound.message")}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link
          href="/sentiers"
          className="inline-flex min-h-11 items-center rounded-full bg-ink px-5 text-sm font-semibold text-paper-raised transition-colors hover:bg-blaze">
          {t("notFound.trails")}
        </Link>
        <Link
          href="/"
          className="inline-flex min-h-11 items-center rounded-full border border-contour px-5 text-sm font-semibold text-ink-soft transition-colors hover:border-ink hover:text-ink">
          {t("notFound.home")}
        </Link>
      </div>
    </main>
  );
}
