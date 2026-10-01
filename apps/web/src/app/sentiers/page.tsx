import type { Metadata } from "next";
import { Suspense } from "react";

import { CatalogueMapLazy } from "@/components/catalogue-map-lazy";
import { Pagination } from "@/components/pagination";
import { TrailCard } from "@/components/trail-card";
import { TrailFilters } from "@/components/trail-filters";
import { listTrails } from "@/lib/api";
import { t } from "@/lib/i18n";

type SearchParams = {
    q?: string;
    effort?: string;
    near?: string;
    lieu?: string;
    radius?: string;
    lmin?: string;
    lmax?: string;
    dmin?: string;
    dmax?: string;
    amin?: string;
    amax?: string;
    loop?: string;
    page?: string;
};

interface Props {
  searchParams: Promise<SearchParams>;
}

function parsePage(raw: string | undefined) {
  return Math.max(1, Number.parseInt(raw ?? "1", 10) || 1);
}

/**
 * Seules les pages du catalogue par défaut sont proposées aux moteurs, chacune
 * canonique sur elle-même (page 2, 3… : sinon les fiches au-delà de la page 1
 * ne sont découvrables par aucun lien indexé). Recherches et filtres : noindex
 * (espace d'URL infini), comme une page vide.
 */
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { page: pageRaw, ...filters } = await searchParams;
  const page = parsePage(pageRaw);
  const filtered = Object.values(filters).some((v) => v != null && v !== "");
  const { trails } = filtered ? { trails: [] } : await listTrails({}, page);
  const title =
    page > 1
      ? `Sentiers de randonnée — page ${page} — En Plein Air`
      : "Sentiers de randonnée — En Plein Air";
  return {
    title,
    description:
      "Catalogue de sentiers de randonnée : recherche par position et difficulté, distance, dénivelé, durée estimée.",
    alternates: { canonical: page > 1 ? `/sentiers?page=${page}` : "/sentiers" },
    ...((filtered || trails.length === 0) && {
      robots: { index: false, follow: true },
    }),
  };
}

export default async function SentiersPage({ searchParams }: Props) {
  const {
    q,
    effort,
    near,
    lieu,
    radius,
    lmin,
    lmax,
    dmin,
    dmax,
    amin,
    amax,
    loop,
    page: pageRaw,
  } = await searchParams;
  const page = parsePage(pageRaw);
  const { trails, nextOffset } = await listTrails(
    { q, effort, near, radius, lmin, lmax, dmin, dmax, amin, amax, loop },
    page,
  );

  // `radius` n'est écrit que par la carte (sync carte→liste) : sa présence
  // signifie que la liste reflète la vue courante, pas un lieu nommé.
  const subtitle =
    near && radius
      ? t("trails.inThisArea")
      : near && lieu
        ? `Autour de ${lieu}`
        : near
          ? "Autour de vous"
          : "Autour de Chamonix";

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-semibold tracking-tight">
            Sentiers
          </h1>
          <p className="mt-1 text-sm text-ink-soft">
            {subtitle} · données dérivées d&apos;OpenStreetMap
          </p>
        </div>
        <p className="text-sm text-ink-faint">
          {trails.length} sentier{trails.length > 1 ? "s" : ""}
          {page > 1 || nextOffset != null ? ` · page ${page}` : ""}
        </p>
      </header>

      <div className="mt-6">
        <Suspense>
          <TrailFilters />
        </Suspense>
      </div>

      {/* La carte reste montée même sans résultat : la démonter détruirait
          l'instance MapLibre et la position de l'utilisateur (un pan sans
          résultat doit laisser la carte en place pour continuer à explorer).
          Seule la colonne liste affiche le message « aucun sentier ». */}
      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]">
        {trails.length === 0 ? (
          <p className="mt-16 text-center text-ink-soft">
            Aucun sentier ne correspond à ces filtres.
          </p>
        ) : (
          <ul className="grid content-start gap-5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {trails.map((trail) => (
              <li key={trail.id}>
                <TrailCard trail={trail} />
              </li>
            ))}
          </ul>
        )}
        {/* Carte façon Airbnb : collante à droite sur grand écran.
            Suspense : exigé par le useSearchParams de la sync carte→liste. */}
        <div className="hidden lg:block">
          <div className="sticky top-24 h-[calc(100vh-8rem)]">
            <Suspense>
              <CatalogueMapLazy trails={trails} />
            </Suspense>
          </div>
        </div>
      </div>

      <Pagination
        page={page}
        hasNext={nextOffset != null}
        searchParams={{ q, effort, near, lieu, radius, lmin, lmax, dmin, dmax, amin, amax, loop }}
      />
    </main>
  );
}
