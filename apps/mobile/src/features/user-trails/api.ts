import { api } from '@/features/auth/session';
import { useLoadable } from '@/lib/use-loadable';

/**
 * Traces GPX importées par l'utilisateur, privées. Mêmes conventions que
 * features/trails/api.ts : fetchs typés + hooks useLoadable (cache offline).
 */

export type UserTrailSummary = NonNullable<
  Awaited<ReturnType<typeof fetchUserTrails>>['data']
>['trails'][number];

export type UserTrailDetail = NonNullable<
  Awaited<ReturnType<typeof fetchUserTrail>>['data']
>;

function fetchUserTrails() {
  return api.GET('/me/trails');
}

function fetchUserTrail(id: string) {
  return api.GET('/me/trails/{trailId}', { params: { path: { trailId: id } } });
}

export function useUserTrails(enabled: boolean) {
  return useLoadable(
    async () => {
      if (!enabled) return [];
      const res = await fetchUserTrails();
      return res.data?.trails ?? null;
    },
    [enabled],
    enabled ? 'user-trails' : undefined,
  );
}

export function useUserTrail(id: string) {
  return useLoadable(
    async () => (await fetchUserTrail(id)).data ?? null,
    [id],
    `user-trail:${id}`,
  );
}

/** Importe une trace GPX. Renvoie null si succès, sinon un message d'erreur. */
export async function importUserTrail(name: string, gpx: string): Promise<string | null> {
  const res = await api.POST('/me/trails', {
    body: { ...(name.trim() ? { name: name.trim() } : {}), gpx },
  });
  return res.error ? (res.error.message ?? 'Import impossible.') : null;
}

export async function deleteUserTrail(id: string): Promise<boolean> {
  const res = await api.DELETE('/me/trails/{trailId}', {
    params: { path: { trailId: id } },
  });
  return !res.error;
}

/** Publie une trace (visibility "public") ou la repasse en privé. */
export async function setUserTrailVisibility(
  id: string,
  visibility: 'public' | 'private',
): Promise<boolean> {
  const res = await api.PATCH('/me/trails/{trailId}', {
    params: { path: { trailId: id } },
    body: { visibility },
  });
  return !res.error;
}
