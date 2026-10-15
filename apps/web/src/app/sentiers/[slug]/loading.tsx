import { t } from "@/lib/i18n";

/**
 * Squelette de la fiche sentier, calqué sur TrailDetailView (titre, résumé,
 * stats, carte), affiché pendant le premier rendu d'une fiche absente du
 * cache ISR. Il ne borne PAS le préchargement : la route est ISR, donc
 * statique pour Next, qui la précharge en entier quand même — d'où le
 * `prefetch={false}` de TrailCard.
 */
export default function Loading() {
  return (
    <main className="flex-1" aria-busy="true">
      <div className="mx-auto w-full max-w-6xl animate-pulse px-6 py-10">
        <p className="sr-only" role="status">
          {t("trail.loading")}
        </p>
        <div className="h-4 w-32 rounded bg-paper-sunken" />
        <div className="mt-5 h-11 w-2/3 max-w-xl rounded-lg bg-paper-sunken sm:h-14" />
        <div className="mt-4 h-4 w-full max-w-2xl rounded bg-paper-sunken" />
        <div className="mt-2 h-4 w-3/4 max-w-xl rounded bg-paper-sunken" />
        <div className="mt-8 flex flex-wrap gap-x-12 gap-y-5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i}>
              <div className="h-3 w-16 rounded bg-paper-sunken" />
              <div className="mt-2 h-7 w-20 rounded bg-paper-sunken" />
            </div>
          ))}
        </div>
        <div className="mt-10 h-96 w-full rounded-xl border border-contour bg-paper-sunken" />
      </div>
    </main>
  );
}
