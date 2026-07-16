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

/**
 * Cloisonnement par utilisateur (RGPD) : les données perso (profil `me`,
 * sentiers favoris, checkpoints…) sont préfixées par l'utilisateur courant
 * pour qu'un compte ne resserve jamais le cache d'un autre sur le même
 * appareil. Vide = espace anonyme (données publiques consultées déconnecté).
 */
let namespace = '';

/**
 * Définit l'espace de cache actif. À appeler depuis la session : passer
 * l'identifiant de l'utilisateur à la connexion, `null` à la déconnexion
 * (retour à l'espace anonyme). Les clés écrites/lues ensuite sont cloisonnées.
 */
export function setCacheNamespace(userId: string | null): void {
  namespace = userId ? `u:${userId}:` : '';
}

function cacheDir(): FileSystem.Directory {
  return new FileSystem.Directory(FileSystem.Paths.cache, 'api-cache');
}

function cacheFile(key: string): FileSystem.File {
  return new FileSystem.File(cacheDir(), `${encodeURIComponent(namespace + key)}.json`);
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

/**
 * Purge totale du cache disque (tous espaces confondus). À appeler à la
 * déconnexion : garantit qu'aucune donnée perso (profil, favoris,
 * checkpoints) ne survit au changement de compte sur l'appareil.
 */
export function clearAllCache(): void {
  try {
    const dir = cacheDir();
    if (dir.exists) dir.delete();
  } catch {
    // Purge best effort : un disque indisponible ne casse jamais l'app.
  }
}
