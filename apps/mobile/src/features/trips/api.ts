import { api } from '@/features/auth/session';
import { useLoadable } from '@/lib/use-loadable';

export type { Trip } from '@epa/api-client';

/**
 * Trips multi-jours : CRUD sur le compte (sync web ↔ mobile), lectures
 * cachées sur disque pour rester consultables hors ligne sur le sentier.
 */

export function useMyTrips(enabled: boolean) {
  return useLoadable(
    async () => {
      if (!enabled) return [];
      const res = await api.GET('/me/trips');
      return res.data?.trips ?? null;
    },
    [enabled],
    enabled ? 'trips' : undefined,
  );
}

export function useTripDetail(tripId: string) {
  return useLoadable(
    async () => {
      const res = await api.GET('/me/trips/{tripId}', {
        params: { path: { tripId } },
      });
      return res.data ?? null;
    },
    [tripId],
    `trip:${tripId}`,
  );
}

export interface TripCreateInput {
  trailId: string;
  days: number;
  partySize: number;
  startDate?: string;
  cuts: number[];
}

export async function createTrip(input: TripCreateInput) {
  try {
    const res = await api.POST('/me/trips', { body: input });
    return res.data ?? null;
  } catch {
    return null;
  }
}

export interface TripUpdateInput {
  days?: number;
  partySize?: number;
  startDate?: string;
  cuts?: number[];
  checkedItems?: string[];
}

export async function updateTrip(tripId: string, patch: TripUpdateInput) {
  try {
    const res = await api.PATCH('/me/trips/{tripId}', {
      params: { path: { tripId } },
      body: patch,
    });
    return res.data ?? null;
  } catch {
    return null;
  }
}

export async function deleteTrip(tripId: string): Promise<boolean> {
  try {
    const res = await api.DELETE('/me/trips/{tripId}', {
      params: { path: { tripId } },
    });
    return !res.error;
  } catch {
    return false;
  }
}
