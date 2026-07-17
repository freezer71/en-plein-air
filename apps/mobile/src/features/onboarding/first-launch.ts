import * as FileSystem from 'expo-file-system';

/**
 * Marqueur disque « l'écran de bienvenue a déjà été vu » : décide si
 * l'onboarding s'affiche au tout premier lancement. Même mécanique que la
 * sortie active (features/outing/active-outing.ts) — un simple fichier dans le
 * dossier document, lu de façon synchrone au montage de l'Explorer.
 */
function welcomeFile(): FileSystem.File {
  return new FileSystem.File(FileSystem.Paths.document, 'welcome-seen.json');
}

export function hasSeenWelcome(): boolean {
  try {
    return welcomeFile().exists;
  } catch {
    // Disque indisponible : ne pas bloquer l'utilisateur sur l'onboarding.
    return true;
  }
}

export function markWelcomeSeen(): void {
  try {
    welcomeFile().write(JSON.stringify({ seenAt: Date.now() }));
  } catch {
    // Best effort : au pire l'onboarding se represente au prochain lancement.
  }
}
