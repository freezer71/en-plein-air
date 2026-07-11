import { useCallback, useEffect, useRef, useState } from 'react';

import type { Trip } from '@epa/api-client';
import { updateTrip } from './api';
import {
  clearPendingChecks,
  loadPendingChecks,
  savePendingChecks,
} from './pending-checks';

/**
 * État coché de la checklist d'un trip, optimiste et utilisable hors ligne :
 * chaque bascule est écrite localement puis synchronisée en tâche de fond ;
 * une synchro échouée (`pending`) est rejouée au prochain affichage.
 */
export function useChecklistState(trip: Trip | null | undefined) {
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const tripId = trip?.id;
  const initializedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!tripId || initializedFor.current === tripId) return;
    initializedFor.current = tripId;
    const local = loadPendingChecks(tripId);
    if (local) {
      // Une synchro attend depuis une session hors ligne : rejeu.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCheckedIds(local);
      setPending(true);
      void updateTrip(tripId, { checkedItems: local }).then((res) => {
        if (res) {
          clearPendingChecks(tripId);
          setPending(false);
        }
      });
    } else {
      setCheckedIds(trip?.checkedItems ?? []);
    }
  }, [tripId, trip]);

  const toggle = useCallback(
    (itemId: string) => {
      if (!tripId) return;
      setCheckedIds((prev) => {
        const next = prev.includes(itemId)
          ? prev.filter((i) => i !== itemId)
          : [...prev, itemId];
        savePendingChecks(tripId, next);
        void updateTrip(tripId, { checkedItems: next }).then((res) => {
          if (res) {
            clearPendingChecks(tripId);
            setPending(false);
          } else {
            setPending(true);
          }
        });
        return next;
      });
    },
    [tripId],
  );

  return { checkedIds, toggle, pending };
}
