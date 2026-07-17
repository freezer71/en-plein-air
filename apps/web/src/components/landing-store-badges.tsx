import { t } from "@/lib/i18n";

/**
 * Badges « stores » maison. L'application n'est pas encore publiée :
 * pas de badges officiels ni de liens morts, juste l'annonce.
 */
export function LandingStoreBadges() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {[t("landing.store.ios"), t("landing.store.android")].map((platform) => (
        <div
          key={platform}
          title={t("landing.store.soon")}
          className="flex min-w-36 cursor-default flex-col rounded-xl bg-ink px-5 py-2.5 text-paper shadow-md">
          <span className="text-[10px] font-medium uppercase tracking-[0.14em] opacity-70">
            {t("landing.store.soon")}
          </span>
          <span className="font-display text-lg font-semibold leading-tight">
            {platform}
          </span>
        </div>
      ))}
    </div>
  );
}
