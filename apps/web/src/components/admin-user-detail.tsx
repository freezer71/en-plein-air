"use client";

import { formatKmValue } from "@epa/core";
import Link from "next/link";
import { useCallback, useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  fetchAdminTrails,
  fetchUser,
  setTrailVisibility,
  type AdminTrail,
} from "@/lib/admin-api";
import { t } from "@/lib/i18n";
import { BUTTON_SMALL_CLASS } from "@/lib/ui-classes";
import { useAdminResource } from "@/lib/use-admin-resource";

/**
 * Détail d'un compte, monté seulement quand sa ligne est dépliée : le
 * démontage annule naturellement les requêtes en vol.
 */
export function AdminUserDetail({
  userId,
  onChanged,
  onReload,
}: {
  userId: string;
  onChanged: (message: string, isError?: boolean) => void;
  onReload: () => void;
}) {
  const loadDetail = useCallback(() => fetchUser(userId), [userId]);
  const { data: detail, state } = useAdminResource(loadDetail);

  const loadTrails = useCallback(
    () =>
      fetchAdminTrails({
        source: "utilisateurs",
        visibility: "all",
        q: "",
        ownerId: userId,
        offset: 0,
      }),
    [userId],
  );
  const { data: trails, reload: reloadTrails } = useAdminResource(loadTrails);

  const [pending, setPending] = useState<AdminTrail | null>(null);
  const [busy, setBusy] = useState(false);

  const unpublish = async () => {
    if (!pending) return;
    setBusy(true);
    const ok = await setTrailVisibility(pending.id, "private");
    setBusy(false);
    const name = pending.name;
    setPending(null);
    onChanged(
      ok ? t("admin.trails.unpublished", { name }) : t("admin.trails.visibilityError"),
      !ok,
    );
    if (ok) {
      reloadTrails();
      onReload();
    }
  };

  const republish = async (trail: AdminTrail) => {
    const ok = await setTrailVisibility(trail.id, "public");
    onChanged(
      ok
        ? t("admin.trails.republished", { name: trail.name })
        : t("admin.trails.visibilityError"),
      !ok,
    );
    if (ok) {
      reloadTrails();
      onReload();
    }
  };

  if (state === "error") {
    return <p className="mt-3 text-sm text-blaze">{t("admin.users.detailError")}</p>;
  }
  if (!detail) {
    return <p className="mt-3 text-sm text-ink-faint">{t("admin.common.loading")}</p>;
  }

  const items = trails?.items ?? [];

  return (
    <div className="mt-3 rounded-xl border border-contour bg-paper p-4 text-sm">
      <h3 className="font-display font-semibold">{t("admin.users.detailAccount")}</h3>
      <ul className="mt-2 space-y-0.5 text-xs text-ink-soft">
        <li>
          {detail.hasPassword
            ? t("admin.users.detailPassword")
            : t("admin.users.detailNoPassword")}
        </li>
        {detail.oauthProviders.length > 0 && (
          <li>
            {t("admin.users.detailProviders", { list: detail.oauthProviders.join(", ") })}
          </li>
        )}
        <li>{t("admin.users.detailSaved", { count: detail.savedTrailsCount })}</li>
        <li>{t("admin.users.tripCount", { count: detail.tripsCount })}</li>
        <li>{t("admin.users.reportCount", { count: detail.reportsCount })}</li>
      </ul>

      <h3 className="mt-4 font-display font-semibold">
        {t("admin.users.detailTrails")}
      </h3>
      {items.length === 0 ? (
        <p className="mt-1 text-xs text-ink-faint">{t("admin.users.detailTrailsEmpty")}</p>
      ) : (
        <ul className="mt-2 divide-y divide-contour">
          {items.map((trail) => (
            <li key={trail.id} className="flex flex-wrap items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <Link
                  href={`/sentiers/${trail.slug}`}
                  className="font-medium hover:text-blaze">
                  {trail.name}
                </Link>
                <p className="text-xs text-ink-faint">
                  {formatKmValue(trail.lengthM)} {t("trails.km")}
                  {trail.visibility === "private" &&
                    ` · ${t("admin.trails.badgePrivate")}`}
                </p>
              </div>
              {trail.visibility === "public" ? (
                <button
                  type="button"
                  onClick={() => setPending(trail)}
                  className={BUTTON_SMALL_CLASS}>
                  {t("admin.trails.unpublish")}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void republish(trail)}
                  className={BUTTON_SMALL_CLASS}>
                  {t("admin.trails.republish")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {pending && (
        <ConfirmDialog
          title={t("admin.trails.unpublishTitle")}
          message={t("admin.trails.unpublishMessage", { name: pending.name })}
          confirmLabel={t("admin.trails.unpublishConfirm")}
          busy={busy}
          onConfirm={() => void unpublish()}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  );
}
