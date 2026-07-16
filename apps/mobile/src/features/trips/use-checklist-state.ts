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
 *
 * Les PATCH sont sérialisés et « dernier gagne » : un seul est en vol à la
 * fois, et la réponse d'un PATCH ancien ne peut plus effacer un cochage plus
 * récent (le serveur finit toujours sur l'état voulu le plus récent).
 */
export function useChecklistState(trip: Trip | null | undefined) {
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const tripId = trip?.id;
  const initializedFor = useRef<string | null>(null);

  // État voulu non encore confirmé par le serveur (null = tout est synchro).
  // Chaque bascule y place un NOUVEAU tableau : l'identité par référence sert
  // à savoir, au retour d'un PATCH, si un état plus récent est arrivé entre-temps.
  const desired = useRef<string[] | null>(null);
  const inFlight = useRef(false);
  // Référence stable vers le dernier `flush` : l'enchaînement d'un PATCH suivant
  // passe par elle plutôt que par une auto-référence directe (interdite par
  // react-hooks car `flush` serait lu avant d'être déclaré).
  const flushRef = useRef<() => void>(() => {});

  const flush = useCallback(() => {
    if (!tripId || inFlight.current) return;
    const target = desired.current;
    if (target === null) return;
    inFlight.current = true;
    void updateTrip(tripId, { checkedItems: target }).then((res) => {
      inFlight.current = false;
      if (!res) {
        // Échec (hors ligne…) : on garde `desired` et on signale pending ;
        // rejeu au prochain cochage ou à la réouverture de l'écran.
        setPending(true);
        return;
      }
      if (desired.current === target) {
        // Ce PATCH a confirmé l'état voulu le plus récent : tout est synchro.
        desired.current = null;
        clearPendingChecks(tripId);
        setPending(false);
      } else {
        // Un cochage plus récent est arrivé pendant l'envoi : on l'enchaîne.
        flushRef.current();
      }
    });
  }, [tripId]);

  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  useEffect(() => {
    if (!tripId || initializedFor.current === tripId) return;
    initializedFor.current = tripId;
    const local = loadPendingChecks(tripId);
    if (local) {
      // Une synchro attend depuis une session hors ligne : rejeu.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCheckedIds(local);
      setPending(true);
      desired.current = local;
      flush();
    } else {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCheckedIds(trip?.checkedItems ?? []);
    }
  }, [tripId, trip, flush]);

  const toggle = useCallback(
    (itemId: string) => {
      if (!tripId) return;
      setCheckedIds((prev) => {
        const next = prev.includes(itemId)
          ? prev.filter((i) => i !== itemId)
          : [...prev, itemId];
        desired.current = next;
        savePendingChecks(tripId, next);
        // `pending` n'est levé qu'en cas d'échec (dans `flush`) : pas de
        // clignotement de la bannière à chaque cochage synchronisé aussitôt.
        flush();
        return next;
      });
    },
    [tripId, flush],
  );

  return { checkedIds, toggle, pending };
}
