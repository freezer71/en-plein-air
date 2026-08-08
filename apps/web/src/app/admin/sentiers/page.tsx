"use client";

import { useCallback, useState } from "react";

import { AdminNotice, type NoticeTone } from "@/components/admin-notice";
import { AdminTrailForm } from "@/components/admin-trail-form";
import { AdminTrailTable } from "@/components/admin-trail-table";
import { OffsetPager } from "@/components/offset-pager";
import {
  ADMIN_PAGE_SIZE,
  fetchAdminTrails,
  type TrailSource,
  type TrailVisibility,
} from "@/lib/admin-api";
import { t } from "@/lib/i18n";
import { INPUT_CLASS } from "@/lib/ui-classes";
import { useAdminResource } from "@/lib/use-admin-resource";
import { useDebouncedValue } from "@/lib/use-debounced-value";

const SOURCES: { value: TrailSource; key: string }[] = [
  { value: "all", key: "sourceAll" },
  { value: "catalogue", key: "sourceCatalogue" },
  { value: "utilisateurs", key: "sourceUsers" },
];

const VISIBILITIES: { value: TrailVisibility; key: string }[] = [
  { value: "all", key: "visibilityAll" },
  { value: "public", key: "visibilityPublic" },
  { value: "private", key: "visibilityPrivate" },
];

function chipClass(active: boolean): string {
  return `rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
    active
      ? "border-ink bg-ink text-paper-raised"
      : "border-contour bg-paper-raised text-ink-soft hover:border-ink-faint"
  }`;
}

/** Catalogue public et traces d'utilisateurs : création, édition, modération. */
export default function AdminTrailsPage() {
  const [source, setSource] = useState<TrailSource>("all");
  const [visibility, setVisibility] = useState<TrailVisibility>("all");
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [notice, setNotice] = useState<{ text: string; tone: NoticeTone } | null>(null);
  const debouncedQuery = useDebouncedValue(query);

  const load = useCallback(
    () => fetchAdminTrails({ source, visibility, q: debouncedQuery, offset }),
    [source, visibility, debouncedQuery, offset],
  );
  const { data, state, reload } = useAdminResource(load);

  const announce = (text: string, isError = false) =>
    setNotice({ text, tone: isError ? "error" : "info" });

  const trails = data?.items ?? [];

  return (
    <section>
      <h1 className="font-display text-3xl font-semibold tracking-tight">
        {t("admin.trails.title")}
      </h1>
      <p className="mt-1 text-sm text-ink-soft">{t("admin.trails.subtitle")}</p>

      <div className="mt-6">
        {notice && (
          <AdminNotice
            message={notice.text}
            tone={notice.tone}
            onDismiss={() => setNotice(null)}
          />
        )}
      </div>

      <div className="grid gap-10 lg:grid-cols-[2fr_3fr]">
        <AdminTrailForm
          onDone={(message) => {
            announce(message);
            reload();
          }}
        />

        <div>
          <input
            className={INPUT_CLASS}
            type="search"
            placeholder={t("admin.trails.searchPlaceholder")}
            aria-label={t("admin.trails.searchPlaceholder")}
            value={query}
            onChange={(e) => {
              // L'offset repart à zéro ici, jamais dans un effet sur la valeur
              // débouncée : sinon une requête partirait avec l'ancienne page.
              setQuery(e.target.value);
              setOffset(0);
            }}
          />

          <div
            className="mt-3 flex flex-wrap gap-2"
            role="group"
            aria-label={t("admin.trails.sourceLabel")}>
            {SOURCES.map(({ value, key }) => (
              <button
                key={value}
                type="button"
                aria-pressed={source === value}
                onClick={() => {
                  setSource(value);
                  setOffset(0);
                }}
                className={chipClass(source === value)}>
                {t(`admin.trails.${key}`)}
              </button>
            ))}
          </div>

          <div
            className="mt-2 flex flex-wrap gap-2"
            role="group"
            aria-label={t("admin.trails.visibilityLabel")}>
            {VISIBILITIES.map(({ value, key }) => (
              <button
                key={value}
                type="button"
                aria-pressed={visibility === value}
                onClick={() => {
                  setVisibility(value);
                  setOffset(0);
                }}
                className={chipClass(visibility === value)}>
                {t(`admin.trails.${key}`)}
              </button>
            ))}
          </div>

          <p className="mt-4 text-sm text-ink-soft">
            {state === "error"
              ? t("admin.common.loadError")
              : t("admin.trails.count", { count: trails.length })}
          </p>

          <div className="mt-3">
            {state === "loading" && !data ? (
              <div className="h-40 animate-pulse rounded-2xl bg-paper-sunken" />
            ) : (
              <AdminTrailTable
                trails={trails}
                query={debouncedQuery}
                onChanged={announce}
                onReload={() => {
                  // Dernière ligne d'une page supprimée : on recule plutôt que
                  // d'afficher une page vide.
                  if (trails.length === 1 && offset > 0) {
                    setOffset((o) => Math.max(0, o - ADMIN_PAGE_SIZE));
                    return;
                  }
                  reload();
                }}
              />
            )}
          </div>

          <OffsetPager
            offset={offset}
            pageSize={ADMIN_PAGE_SIZE}
            hasNext={data?.nextOffset != null}
            onChange={setOffset}
          />
        </div>
      </div>
    </section>
  );
}
