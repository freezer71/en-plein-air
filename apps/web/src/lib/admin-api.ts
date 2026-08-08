"use client";

import type {
  AdminStats,
  AdminTrailSummary,
  AdminUser,
  AdminUserDetail,
  TrailReport,
} from "@epa/api-client";

import { api } from "@/lib/web-session";

/**
 * Tous les appels de l'espace d'administration, au même endroit.
 *
 * Chaque fonction renvoie null en cas d'échec : les pages n'ont pas à
 * interpréter les enveloppes d'erreur d'openapi-fetch, et l'unique point de
 * contact avec le contrat reste ce fichier.
 */

/** Taille de page des listes d'administration (offset/limit, pas de COUNT). */
export const ADMIN_PAGE_SIZE = 50;

export type { AdminStats, AdminUser, AdminUserDetail, TrailReport };
export type AdminTrail = AdminTrailSummary;

export type TrailSource = "catalogue" | "utilisateurs" | "all";
export type TrailVisibility = "public" | "private" | "all";
export type ReportStatus = "open" | "resolved" | "rejected" | "all";

export interface Page<T> {
  items: T[];
  /** null = plus de page suivante. */
  nextOffset: number | null;
}

// --- Tableau de bord ---

export async function fetchStats(): Promise<AdminStats | null> {
  const res = await api.GET("/admin/stats");
  return res.data ?? null;
}

// --- Contenus ---

export interface TrailFilters {
  source: TrailSource;
  visibility: TrailVisibility;
  q: string;
  ownerId?: string;
  offset: number;
}

export async function fetchAdminTrails(
  filters: TrailFilters,
): Promise<Page<AdminTrail> | null> {
  const res = await api.GET("/admin/trails", {
    params: {
      query: {
        source: filters.source,
        visibility: filters.visibility,
        limit: ADMIN_PAGE_SIZE,
        ...(filters.q ? { q: filters.q } : {}),
        ...(filters.ownerId ? { ownerId: filters.ownerId } : {}),
        ...(filters.offset > 0 ? { offset: filters.offset } : {}),
      },
    },
  });
  if (!res.data) return null;
  return { items: res.data.trails, nextOffset: res.data.nextOffset ?? null };
}

export async function createTrail(body: {
  name: string;
  ref?: string;
  description?: string;
  gpx: string;
}): Promise<{ name: string; lengthM: number; ascentM?: number; effortLevel?: number } | null> {
  const res = await api.POST("/admin/trails", { body });
  return res.data ?? null;
}

export async function updateTrailDescription(
  trailId: string,
  description: string,
): Promise<boolean> {
  const res = await api.PATCH("/admin/trails/{trailId}", {
    params: { path: { trailId } },
    body: { description },
  });
  return !res.error;
}

/** Dépublie ou republie sans supprimer. */
export async function setTrailVisibility(
  trailId: string,
  visibility: "public" | "private",
): Promise<boolean> {
  const res = await api.PATCH("/admin/trails/{trailId}", {
    params: { path: { trailId } },
    body: { visibility },
  });
  return !res.error;
}

export async function deleteTrail(trailId: string): Promise<boolean> {
  const res = await api.DELETE("/admin/trails/{trailId}", {
    params: { path: { trailId } },
  });
  return !res.error;
}

// --- Modération ---

export async function fetchReports(
  status: ReportStatus,
  offset: number,
): Promise<Page<TrailReport> | null> {
  const res = await api.GET("/admin/reports", {
    params: {
      query: {
        status,
        limit: ADMIN_PAGE_SIZE,
        ...(offset > 0 ? { offset } : {}),
      },
    },
  });
  if (!res.data) return null;
  return { items: res.data.reports, nextOffset: res.data.nextOffset ?? null };
}

export async function closeReport(
  reportId: string,
  status: "resolved" | "rejected",
): Promise<boolean> {
  const res = await api.PATCH("/admin/reports/{reportId}", {
    params: { path: { reportId } },
    body: { status },
  });
  return !res.error;
}

// --- Comptes ---

export async function fetchUsers(
  q: string,
  offset: number,
): Promise<Page<AdminUser> | null> {
  const res = await api.GET("/admin/users", {
    params: {
      query: {
        limit: ADMIN_PAGE_SIZE,
        ...(q ? { q } : {}),
        ...(offset > 0 ? { offset } : {}),
      },
    },
  });
  if (!res.data) return null;
  return { items: res.data.users, nextOffset: res.data.nextOffset ?? null };
}

export async function fetchUser(userId: string): Promise<AdminUserDetail | null> {
  const res = await api.GET("/admin/users/{userId}", {
    params: { path: { userId } },
  });
  return res.data ?? null;
}

export async function setUserRole(
  userId: string,
  role: "user" | "admin",
): Promise<boolean> {
  const res = await api.PATCH("/admin/users/{userId}", {
    params: { path: { userId } },
    body: { role },
  });
  return !res.error;
}

export async function deleteUser(userId: string): Promise<boolean> {
  const res = await api.DELETE("/admin/users/{userId}", {
    params: { path: { userId } },
  });
  return !res.error;
}
