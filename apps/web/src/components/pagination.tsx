import Link from "next/link";

import { ArrowLeftIcon, ArrowRightIcon } from "@/components/icons";
import { t } from "@/lib/i18n";

interface PaginationProps {
  page: number;
  hasNext: boolean;
  /** Filtres actifs, préservés dans les liens (page exclue). */
  searchParams: Record<string, string | undefined>;
}

function pageHref(
  searchParams: Record<string, string | undefined>,
  page: number,
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (value && key !== "page") params.set(key, value);
  }
  // Page 1 = URL canonique sans paramètre.
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `/sentiers?${qs}` : "/sentiers";
}

const linkClass =
  "inline-flex items-center gap-1.5 rounded-full border border-contour bg-paper-raised px-4 py-1.5 text-sm text-ink-soft transition-colors hover:border-ink-faint";
const disabledClass =
  "inline-flex items-center gap-1.5 rounded-full border border-contour px-4 py-1.5 text-sm text-ink-faint opacity-50";

/** Pagination du catalogue : liens serveur Précédent/Suivant, filtres préservés. */
export function Pagination({ page, hasNext, searchParams }: PaginationProps) {
  if (page === 1 && !hasNext) return null;
  return (
    <nav aria-label={t("pagination.label")} className="mt-10 flex items-center justify-center gap-4">
      {page > 1 ? (
        <Link href={pageHref(searchParams, page - 1)} className={linkClass} rel="prev">
          <ArrowLeftIcon size={14} />
          {t("pagination.previous")}
        </Link>
      ) : (
        <span className={disabledClass} aria-hidden>
          <ArrowLeftIcon size={14} />
          {t("pagination.previous")}
        </span>
      )}
      <span className="text-sm text-ink-faint">{t("pagination.page", { page })}</span>
      {hasNext ? (
        <Link href={pageHref(searchParams, page + 1)} className={linkClass} rel="next">
          {t("pagination.next")}
          <ArrowRightIcon size={14} />
        </Link>
      ) : (
        <span className={disabledClass} aria-hidden>
          {t("pagination.next")}
          <ArrowRightIcon size={14} />
        </span>
      )}
    </nav>
  );
}
