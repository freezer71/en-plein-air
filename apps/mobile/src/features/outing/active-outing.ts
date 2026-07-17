import * as FileSystem from 'expo-file-system';

import { elapsedMs, type OutingMarker, type OutingTimer } from '@epa/core';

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

/** Récap figé d'une sortie terminée, passé à l'écran de récap. */
export interface OutingRecap {
  slug: string;
  name: string;
  /** Durée réelle du chrono (ms), pause comprise. */
  elapsedMs: number;
  /** Distance parcourue le long du tracé (m). */
  traveledM: number;
  markers: OutingMarker[];
}

/**
 * Fige la sortie active en un récap de fin. Le chrono et les marqueurs sont
 * relus depuis le disque (source de vérité, persistée à chaque changement) ;
 * le nom et la distance parcourue viennent de l'écran (dérivés du sentier
 * chargé). À appeler AVANT `clearActiveOuting`. Null si aucune sortie active.
 */
export function snapshotOutingRecap(live: {
  name: string;
  traveledM: number | null;
  nowMs: number;
}): OutingRecap | null {
  const active = loadActiveOuting();
  if (!active) return null;
  return {
    slug: active.slug,
    name: live.name,
    elapsedMs: elapsedMs(active.timer, live.nowMs),
    traveledM: Math.max(0, live.traveledM ?? 0),
    markers: active.markers ?? [],
  };
}
