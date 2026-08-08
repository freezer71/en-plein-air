"use client";

import { useCallback, useState } from "react";

import { AdminNotice, type NoticeTone } from "@/components/admin-notice";
import { AdminUserTable } from "@/components/admin-user-table";
import { OffsetPager } from "@/components/offset-pager";
import { ADMIN_PAGE_SIZE, fetchUsers } from "@/lib/admin-api";
import { t } from "@/lib/i18n";
import { INPUT_CLASS } from "@/lib/ui-classes";
import { useAdminResource } from "@/lib/use-admin-resource";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { useSession } from "@/lib/web-session";

/** Comptes : recherche, rôles, suppression, contenus publiés. */
export default function AdminUsersPage() {
  const currentUser = useSession((s) => s.user);
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [notice, setNotice] = useState<{ text: string; tone: NoticeTone } | null>(null);
  const debouncedQuery = useDebouncedValue(query);

  const load = useCallback(
    () => fetchUsers(debouncedQuery, offset),
    [debouncedQuery, offset],
  );
  const { data, state, reload } = useAdminResource(load);

  const users = data?.items ?? [];

  return (
    <section>
      <h1 className="font-display text-3xl font-semibold tracking-tight">
        {t("admin.users.title")}
      </h1>
      <p className="mt-1 text-sm text-ink-soft">{t("admin.users.subtitle")}</p>

      <div className="mt-6">
        {notice && (
          <AdminNotice
            message={notice.text}
            tone={notice.tone}
            onDismiss={() => setNotice(null)}
          />
        )}
      </div>

      <input
        className={`${INPUT_CLASS} max-w-md`}
        type="search"
        placeholder={t("admin.users.searchPlaceholder")}
        aria-label={t("admin.users.searchPlaceholder")}
        value={query}
        onChange={(e) => {
          // Remise à zéro de la page dans le gestionnaire, pas dans un effet.
          setQuery(e.target.value);
          setOffset(0);
        }}
      />

      <p className="mt-4 text-sm text-ink-soft">
        {state === "error"
          ? t("admin.common.loadError")
          : t("admin.users.count", { count: users.length })}
      </p>

      <div className="mt-3">
        {state === "loading" && !data ? (
          <div className="h-40 animate-pulse rounded-2xl bg-paper-sunken" />
        ) : (
          <AdminUserTable
            users={users}
            query={debouncedQuery}
            currentUserId={currentUser?.id}
            onChanged={(text, isError) =>
              setNotice({ text, tone: isError ? "error" : "info" })
            }
            onReload={() => {
              // Dernier compte d'une page supprimé : reculer d'une page.
              if (users.length === 1 && offset > 0) {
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
    </section>
  );
}
