import Link from "next/link";
import type { ReactNode } from "react";

import { LEGAL } from "@/lib/legal";

/**
 * Coquille commune aux pages légales : titre, date de dernière mise à jour et
 * pile de sections. Garde une mise en page et une typographie identiques d’une
 * page à l’autre (confidentialité, mentions, CGU, cookies, suppression).
 */
export function LegalPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-16">
      <h1 className="font-display text-3xl font-semibold text-ink">{title}</h1>
      <p className="mt-2 text-sm text-ink-faint">
        Dernière mise à jour : {LEGAL.lastUpdated}
      </p>
      {intro ? <p className="mt-6 text-ink-soft">{intro}</p> : null}
      <div className="mt-10 space-y-10">{children}</div>
    </main>
  );
}

/** Section titrée d’une page légale (h2 + contenu). */
export function LegalSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3 text-ink-soft">
      <h2 className="text-xl font-semibold text-ink">{title}</h2>
      {children}
    </section>
  );
}

/** Lien interne stylé de façon cohérente dans les pages légales. */
export function LegalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="text-blaze underline underline-offset-4">
      {children}
    </Link>
  );
}
