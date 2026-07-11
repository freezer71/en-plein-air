import * as FileSystem from 'expo-file-system';

import type { OutingMarker, OutingTimer } from '@epa/core';

/**
 * Sortie active persistée sur disque : permet de reprendre le guidage (et
 * son chrono, pause comprise) après une fermeture de l'app. Une seule
 * sortie active à la fois — en démarrer une nouvelle écrase la précédente.
 * Les marqueurs de sortie (« ma tente est ici ») vivent dans le même
 * fichier : 100 % hors ligne, purgés avec la sortie.
 */
export interface ActiveOuting {
  slug: string;
  timer: OutingTimer;
  markers?: OutingMarker[];
}

function outingFile(): FileSystem.File {
  return new FileSystem.File(FileSystem.Paths.document, 'active-outing.json');
}

export function loadActiveOuting(): ActiveOuting | null {
  try {
    const file = outingFile();
    if (!file.exists) return null;
    const data = JSON.parse(file.textSync()) as Partial<ActiveOuting>;
    if (
      typeof data.slug !== 'string' ||
      typeof data.timer?.accumulatedMs !== 'number'
    ) {
      return null;
    }
    return data as ActiveOuting;
  } catch {
    return null;
  }
}

export function saveActiveOuting(outing: ActiveOuting): void {
  try {
    const file = outingFile();
    file.write(JSON.stringify(outing));
  } catch {
    // Disque indisponible : la sortie ne survivra pas à une fermeture.
  }
}

export function clearActiveOuting(): void {
  try {
    const file = outingFile();
    if (file.exists) file.delete();
  } catch {
    // Rien à faire : au pire, la reprise proposera une sortie terminée.
  }
}
