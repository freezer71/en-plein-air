"use client";

import { ArrowLeftIcon, ArrowRightIcon } from "@/components/icons";
import { t } from "@/lib/i18n";

interface OffsetPagerProps {
  offset: number;
  pageSize: number;
  /** `nextOffset != null` — l'API ne renvoie jamais de nombre total de pages. */
  hasNext: boolean;
  onChange: (offset: number) => void;
}

const buttonClass =
  "inline-flex items-center gap-1.5 rounded-full border border-contour bg-paper-raised px-4 py-1.5 text-sm text-ink-soft transition-colors hover:border-ink-faint disabled:opacity-40 disabled:hover:border-contour";

/**
 * Pagination des listes d'administration, pilotée par un état local.
 *
 * Volontairement distincte de <Pagination> : celle-ci sert le catalogue public
 * avec des liens serveur pour des URL partageables et indexables. L'espace
 * d'administration est en noindex, derrière une garde de rôle cliente, et ses
 * données viennent du client authentifié — mettre l'offset dans l'URL
 * imposerait un useSearchParams (donc une frontière Suspense) sans bénéfice.
 */
export function OffsetPager({
  offset,
  pageSize,
  hasNext,
  onChange,
}: OffsetPagerProps) {
  const hasPrev = offset > 0;
  if (!hasPrev && !hasNext) return null;
  const page = Math.floor(offset / pageSize) + 1;

  return (
    <nav
      aria-label={t("pagination.label")}
      className="mt-6 flex items-center justify-between gap-4">
      <button
        type="button"
        onClick={() => onChange(Math.max(0, offset - pageSize))}
        disabled={!hasPrev}
        className={buttonClass}>
        <ArrowLeftIcon size={14} />
        {t("pagination.previous")}
      </button>
      <span className="text-sm text-ink-faint">{t("pagination.page", { page })}</span>
      <button
        type="button"
        onClick={() => onChange(offset + pageSize)}
        disabled={!hasNext}
        className={buttonClass}>
        {t("pagination.next")}
        <ArrowRightIcon size={14} />
      </button>
    </nav>
  );
}
