"use client";

import { useState } from "react";

import { AdminUserDetail } from "@/components/admin-user-detail";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { deleteUser, setUserRole, type AdminUser } from "@/lib/admin-api";
import { formatDateFr } from "@/lib/format";
import { t } from "@/lib/i18n";
import { BUTTON_SMALL_CLASS, LIST_CLASS } from "@/lib/ui-classes";

type Pending =
  | { kind: "promote" | "demote"; user: AdminUser }
  | { kind: "delete"; user: AdminUser };

interface AdminUserTableProps {
  users: AdminUser[];
  query: string;
  /** Compte connecté : ses propres actions sensibles ne sont pas proposées. */
  currentUserId: string | undefined;
  onChanged: (message: string, isError?: boolean) => void;
  onReload: () => void;
}

export function AdminUserTable({
  users,
  query,
  currentUserId,
  onChanged,
  onReload,
}: AdminUserTableProps) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);

  const confirmPending = async () => {
    if (!pending) return;
    setBusy(true);
    const { kind, user } = pending;
    const name = user.displayName || user.email;
    let ok: boolean;
    if (kind === "delete") {
      ok = await deleteUser(user.id);
    } else {
      ok = await setUserRole(user.id, kind === "promote" ? "admin" : "user");
    }
    setBusy(false);
    setPending(null);
    if (kind === "delete") {
      onChanged(
        ok ? t("admin.users.deleted", { name }) : t("admin.users.deleteError"),
        !ok,
      );
    } else {
      onChanged(
        ok ? t("admin.users.roleUpdated", { name }) : t("admin.users.roleError"),
        !ok,
      );
    }
    if (ok) onReload();
  };

  if (users.length === 0) {
    return (
      <EmptyState
        message={query ? t("admin.users.emptySearch", { query }) : t("admin.users.empty")}
      />
    );
  }

  return (
    <div>
      <ul className={LIST_CLASS}>
        {users.map((user) => {
          const isSelf = user.id === currentUserId;
          const isAdmin = user.role === "admin";
          const name = user.displayName || user.email;
          return (
            <li key={user.id} className="px-4 py-3 text-sm">
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{name}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        isAdmin ? "bg-info/10 text-info" : "bg-paper-sunken text-ink-soft"
                      }`}>
                      {isAdmin ? t("admin.users.roleAdmin") : t("admin.users.roleUser")}
                    </span>
                    {isSelf && (
                      <span className="rounded-full bg-paper-sunken px-2 py-0.5 text-xs font-medium text-ink-soft">
                        {t("admin.users.you")}
                      </span>
                    )}
                    {!user.emailVerified && (
                      <span className="rounded-full bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning">
                        {t("admin.users.emailUnverified")}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-ink-soft">{user.email}</p>
                  <p className="mt-0.5 text-xs text-ink-faint">
                    {t("admin.users.createdAt", { date: formatDateFr(user.createdAt) })}
                    {" · "}
                    {t("admin.users.trailCount", { count: user.trailsCount })}
                    {" · "}
                    {t("admin.users.tripCount", { count: user.tripsCount })}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setExpanded((id) => (id === user.id ? null : user.id))
                    }
                    className={BUTTON_SMALL_CLASS}>
                    {expanded === user.id
                      ? t("admin.users.detailClose")
                      : t("admin.users.detailOpen")}
                  </button>

                  {/* Sur sa propre ligne, l'interface ne propose pas l'arme :
                      le serveur refuse aussi, mais autant ne pas la montrer. */}
                  {!isSelf && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setPending({ kind: isAdmin ? "demote" : "promote", user })
                        }
                        className={BUTTON_SMALL_CLASS}>
                        {isAdmin ? t("admin.users.demote") : t("admin.users.promote")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPending({ kind: "delete", user })}
                        className="rounded-full border border-blaze px-3 py-1 text-xs font-medium text-blaze transition-colors hover:bg-blaze hover:text-white">
                        {t("admin.users.delete")}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {expanded === user.id && (
                <AdminUserDetail
                  userId={user.id}
                  onChanged={onChanged}
                  onReload={onReload}
                />
              )}
            </li>
          );
        })}
      </ul>

      {pending?.kind === "promote" && (
        <ConfirmDialog
          title={t("admin.users.promoteTitle")}
          message={t("admin.users.promoteMessage", {
            name: pending.user.displayName || pending.user.email,
          })}
          confirmLabel={t("admin.users.promoteConfirm")}
          busy={busy}
          onConfirm={() => void confirmPending()}
          onCancel={() => setPending(null)}
        />
      )}
      {pending?.kind === "demote" && (
        <ConfirmDialog
          danger
          title={t("admin.users.demoteTitle")}
          message={t("admin.users.demoteMessage", {
            name: pending.user.displayName || pending.user.email,
          })}
          confirmLabel={t("admin.users.demoteConfirm")}
          busy={busy}
          onConfirm={() => void confirmPending()}
          onCancel={() => setPending(null)}
        />
      )}
      {pending?.kind === "delete" && (
        <ConfirmDialog
          danger
          title={t("admin.users.deleteTitle")}
          message={t("admin.users.deleteMessage", {
            name: pending.user.displayName || pending.user.email,
          })}
          // Retaper l'email plutôt qu'un mot générique : ici le risque n'est pas
          // de cliquer par mégarde, c'est de se tromper de compte.
          confirmWord={pending.user.email}
          confirmWordLabel={t("admin.users.deleteConfirmLabel")}
          confirmLabel={t("admin.users.deleteConfirm")}
          busy={busy}
          onConfirm={() => void confirmPending()}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  );
}
