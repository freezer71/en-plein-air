import { t } from "@/lib/i18n";

const APP_STORE_URL = "https://apps.apple.com/fr/app/en-plein-air/id6790591737";

/**
 * Badges « stores » maison. iOS est publié : son badge est un vrai lien vers
 * l'App Store. Android ne l'est pas encore : pas de badge officiel ni de lien
 * mort, juste l'annonce.
 */
export function LandingStoreBadges() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <a
        href={APP_STORE_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t("landing.store.iosAria")}
        className="flex min-w-36 flex-col rounded-xl bg-ink px-5 py-2.5 text-paper shadow-md transition-transform hover:-translate-y-0.5">
        <span className="text-[10px] font-medium uppercase tracking-[0.14em] opacity-70">
          {t("landing.store.availableOn")}
        </span>
        <span className="font-display text-lg font-semibold leading-tight">
          {t("landing.store.appStore")}
        </span>
      </a>
      <div
        title={t("landing.store.soon")}
        className="flex min-w-36 cursor-default flex-col rounded-xl bg-ink px-5 py-2.5 text-paper opacity-80 shadow-md">
        <span className="text-[10px] font-medium uppercase tracking-[0.14em] opacity-70">
          {t("landing.store.soon")}
        </span>
        <span className="font-display text-lg font-semibold leading-tight">
          {t("landing.store.android")}
        </span>
      </div>
    </div>
  );
}
