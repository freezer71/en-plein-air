import * as FileSystem from 'expo-file-system';

/**
 * Cache disque des réponses API : toute donnée consultée en ligne reste
 * disponible hors ligne (et après redémarrage). Lecture/écriture best
 * effort — un disque indisponible ne casse jamais l'app.
 */

interface CacheEntry {
  storedAt: number;
  data: unknown;
}

function cacheDir(): FileSystem.Directory {
  return new FileSystem.Directory(FileSystem.Paths.cache, 'api-cache');
}

function cacheFile(key: string): FileSystem.File {
  return new FileSystem.File(cacheDir(), `${encodeURIComponent(key)}.json`);
}

export function readApiCache(key: string): CacheEntry | null {
  try {
    const file = cacheFile(key);
    if (!file.exists) return null;
    const entry = JSON.parse(file.textSync()) as Partial<CacheEntry>;
    if (typeof entry.storedAt !== 'number' || entry.data === undefined) {
      return null;
    }
    return entry as CacheEntry;
  } catch {
    return null;
  }
}

export function writeApiCache(key: string, data: unknown): void {
  try {
    const dir = cacheDir();
    if (!dir.exists) dir.create();
    cacheFile(key).write(JSON.stringify({ storedAt: Date.now(), data }));
  } catch {
    // Cache best effort : tant pis pour cette entrée.
  }
}
