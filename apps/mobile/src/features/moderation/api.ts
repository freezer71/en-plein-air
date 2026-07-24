import { api } from '@/features/auth/session';
import { useLoadable } from '@/lib/use-loadable';

/**
 * Modération du contenu publié par les autres utilisateurs : signalement d'un
 * sentier et masquage d'un auteur. Mêmes conventions que les autres features
 * (fetchs typés, mutations → booléen de succès, lectures via useLoadable).
 */

export type ReportReason =
  | 'contenu_inapproprie'
  | 'danger'
  | 'droits'
  | 'spam'
  | 'autre';

/** Motifs proposés, dans l'ordre d'affichage de la modale. */
export const REPORT_REASONS: ReportReason[] = [
  'contenu_inapproprie',
  'danger',
  'droits',
  'spam',
  'autre',
];

/**
 * Signale un sentier publié. Fonctionne sans compte : la voie de recours doit
 * être ouverte à qui peut voir le contenu.
 */
export async function reportTrail(
  slug: string,
  reason: ReportReason,
  comment: string,
): Promise<boolean> {
  const res = await api.POST('/trails/{slug}/report', {
    params: { path: { slug } },
    body: { reason, ...(comment.trim() ? { comment: comment.trim() } : {}) },
  });
  return !res.error;
}

export async function blockAuthor(ownerId: string): Promise<boolean> {
  const res = await api.PUT('/me/blocked-authors/{userId}', {
    params: { path: { userId: ownerId } },
  });
  return !res.error;
}

export async function unblockAuthor(ownerId: string): Promise<boolean> {
  const res = await api.DELETE('/me/blocked-authors/{userId}', {
    params: { path: { userId: ownerId } },
  });
  return !res.error;
}

export function useBlockedAuthors(enabled: boolean) {
  return useLoadable(
    async () => {
      if (!enabled) return [];
      const res = await api.GET('/me/blocked-authors');
      return res.data?.authors ?? null;
    },
    [enabled],
    enabled ? 'blocked-authors' : undefined,
  );
}
