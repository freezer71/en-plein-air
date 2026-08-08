import Link from "next/link";

import { t } from "@/lib/i18n";
import { formatNumberFr } from "@/lib/format";

interface StatCardProps {
  label: string;
  /** Valeur absente (contrat en décalage, chargement partiel) : « — ». */
  value: number | undefined;
  hint?: string;
  /** Met la carte en évidence quand elle appelle une action (file à traiter). */
  alert?: boolean;
  href?: string;
}

/** Carte de chiffre clé du tableau de bord. */
export function StatCard({ label, value, hint, alert = false, href }: StatCardProps) {
  const highlight = alert && value !== undefined && value > 0;
  const body = (
    <>
      <p className="text-xs font-semibold uppercase tracking-wider text-ink-faint">
        {label}
      </p>
      <p
        className={`mt-2 font-display text-3xl font-semibold tabular-nums ${
          highlight ? "text-blaze" : ""
        }`}>
        {value === undefined ? t("admin.common.unavailable") : formatNumberFr(value)}
      </p>
      {hint && <p className="mt-1 text-xs text-ink-soft">{hint}</p>}
    </>
  );

  const className = `block rounded-2xl border bg-paper-raised p-5 ${
    highlight ? "border-blaze" : "border-contour"
  } ${href ? "transition-colors hover:border-ink-faint" : ""}`;

  if (href) {
    return (
      <Link href={href} className={className}>
        {body}
      </Link>
    );
  }
  return <div className={className}>{body}</div>;
}
