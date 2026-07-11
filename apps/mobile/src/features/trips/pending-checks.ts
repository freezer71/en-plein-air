import * as FileSystem from 'expo-file-system';

/**
 * Cochage de checklist hors ligne : l'état coché est appliqué localement
 * tout de suite (fichier disque, pattern active-outing), le PATCH serveur
 * est tenté en tâche de fond et rejoué au prochain affichage si le réseau
 * manquait. Conflit résolu au dernier écrit (usage mono-utilisateur).
 */

interface PendingChecks {
  /** tripId → items cochés en attente de synchronisation serveur. */
  [tripId: string]: { checkedItems: string[]; updatedAt: number };
}

function checksFile(): FileSystem.File {
  return new FileSystem.File(FileSystem.Paths.document, 'pending-checks.json');
}

function loadAll(): PendingChecks {
  try {
    const file = checksFile();
    if (!file.exists) return {};
    return JSON.parse(file.textSync()) as PendingChecks;
  } catch {
    return {};
  }
}

function saveAll(all: PendingChecks): void {
  try {
    checksFile().write(JSON.stringify(all));
  } catch {
    // Disque indisponible : le cochage ne survivra pas hors ligne.
  }
}

export function loadPendingChecks(tripId: string): string[] | null {
  return loadAll()[tripId]?.checkedItems ?? null;
}

export function savePendingChecks(tripId: string, checkedItems: string[]): void {
  const all = loadAll();
  all[tripId] = { checkedItems, updatedAt: Date.now() };
  saveAll(all);
}

export function clearPendingChecks(tripId: string): void {
  const all = loadAll();
  if (!(tripId in all)) return;
  delete all[tripId];
  saveAll(all);
}
