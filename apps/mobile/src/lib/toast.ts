import { create } from 'zustand';

/**
 * Toasts éphémères : file d'attente simple pilotée par un store zustand, un
 * host unique (components/toast-host.tsx) monté à la racine les rend au-dessus
 * de tout. Le CONTRAT public (`showToast` + `ToastKind`) est figé : d'autres
 * pistes s'y câblent à l'intégration, ne pas en changer la signature.
 */

export type ToastKind = 'success' | 'error' | 'info';

export interface Toast {
  id: number;
  message: string;
  kind: ToastKind;
}

/** Durée d'affichage avant disparition automatique. */
const TOAST_TTL_MS = 2500;

interface ToastState {
  queue: Toast[];
  push: (message: string, kind: ToastKind) => void;
}

let nextId = 0;

const useToastStore = create<ToastState>((set) => ({
  queue: [],
  push: (message, kind) => {
    const id = ++nextId;
    set((s) => ({ queue: [...s.queue, { id, message, kind }] }));
    setTimeout(() => {
      set((s) => ({ queue: s.queue.filter((toast) => toast.id !== id) }));
    }, TOAST_TTL_MS);
  },
}));

/** File d'attente courante — abonnement réservé au host. */
export function useToasts(): Toast[] {
  return useToastStore((s) => s.queue);
}

/**
 * Affiche un toast. `kind` par défaut « info ». Appelable de n'importe où
 * (hors composant) : signale une action aboutie, échouée, ou une info brève.
 */
export function showToast(message: string, kind: ToastKind = 'info'): void {
  useToastStore.getState().push(message, kind);
}
