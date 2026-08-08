"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { GridIcon, PeopleIcon, TrailIcon, WarningIcon } from "@/components/icons";
import { t } from "@/lib/i18n";
import { useSession } from "@/lib/web-session";

const SECTIONS = [
  { href: "/admin", key: "dashboard", Icon: GridIcon },
  { href: "/admin/sentiers", key: "trails", Icon: TrailIcon },
  { href: "/admin/signalements", key: "reports", Icon: WarningIcon },
  { href: "/admin/utilisateurs", key: "users", Icon: PeopleIcon },
] as const;

/**
 * Coque de l'espace d'administration : garde de rôle et navigation.
 *
 * La garde vit ici plutôt que dans chaque page : le shell ne rend pas ses
 * enfants tant que le rôle n'est pas confirmé, donc aucune page ne monte et
 * aucun chargement ne part vers l'API avant l'autorisation. L'autorisation
 * réelle reste évidemment côté serveur (le rôle y est relu à chaque requête) ;
 * ce qui suit ne fait qu'éviter d'afficher et de demander l'inutile.
 */
export function AdminShell({ children }: { children: React.ReactNode }) {
  const status = useSession((s) => s.status);
  const user = useSession((s) => s.user);
  const pathname = usePathname();

  // bootstrap() n'est appelé que par l'en-tête du site, toujours monté : on lit
  // le store sans le relancer, sinon deux GET /me concurrents partiraient.

  // Le store démarre toujours en « loading » : cette branche rend le même
  // balisage côté serveur et au premier passage client, donc pas d'écart
  // d'hydratation.
  if (status === "loading") {
    return (
      <main className="flex flex-1 items-center justify-center px-6 py-24">
        <p className="text-sm text-ink-faint">{t("admin.guard.loading")}</p>
      </main>
    );
  }

  if (status === "signedOut") {
    return (
      <AccessDenied
        title={t("admin.guard.signedOutTitle")}
        body={t("admin.guard.signedOutBody")}
        href="/connexion"
        cta={t("admin.guard.signedOutCta")}
      />
    );
  }

  // Connecté sans les droits : message distinct — proposer « se connecter » à
  // quelqu'un qui l'est déjà est une impasse.
  if (user?.role !== "admin") {
    return (
      <AccessDenied
        title={t("admin.guard.forbiddenTitle")}
        body={t("admin.guard.forbiddenBody")}
        href="/"
        cta={t("admin.guard.forbiddenCta")}
      />
    );
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
      <p className="text-xs font-semibold uppercase tracking-wider text-ink-faint">
        {t("admin.title")}
      </p>

      {/* Défilement horizontal sous 640 px : quatre pastilles n'y tiennent pas. */}
      <nav
        aria-label={t("admin.nav.label")}
        className="mt-3 flex gap-2 overflow-x-auto pb-1">
        {SECTIONS.map(({ href, key, Icon }) => {
          // Égalité stricte : le tableau de bord ne doit pas s'allumer quand on
          // est sur une sous-section.
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
                active
                  ? "border-ink bg-ink text-paper-raised"
                  : "border-contour bg-paper-raised text-ink-soft hover:border-ink-faint"
              }`}>
              <Icon size={14} />
              {t(`admin.nav.${key}`)}
            </Link>
          );
        })}
      </nav>

      <div className="mt-8">{children}</div>
    </main>
  );
}

function AccessDenied({
  title,
  body,
  href,
  cta,
}: {
  title: string;
  body: string;
  href: string;
  cta: string;
}) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-6 py-24 text-center">
      <h1 className="font-display text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-ink-soft">{body}</p>
      <Link
        href={href}
        className="mt-6 text-blaze underline underline-offset-4 hover:no-underline">
        {cta}
      </Link>
    </main>
  );
}
