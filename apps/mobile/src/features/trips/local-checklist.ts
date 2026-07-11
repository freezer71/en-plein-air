import * as FileSystem from 'expo-file-system';

/**
 * État coché du guide générique du sac (hors trip) : purement local, sans
 * compte ni réseau — même pattern disque que la sortie active.
 */

function file(): FileSystem.File {
  return new FileSystem.File(FileSystem.Paths.document, 'generic-checklist.json');
}

export function loadLocalChecklist(): string[] {
  try {
    const f = file();
    if (!f.exists) return [];
    const data = JSON.parse(f.textSync());
    return Array.isArray(data) ? data.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveLocalChecklist(checkedIds: string[]): void {
  try {
    file().write(JSON.stringify(checkedIds));
  } catch {
    // Disque indisponible : le cochage ne survivra pas à une fermeture.
  }
}
