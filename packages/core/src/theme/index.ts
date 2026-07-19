/**
 * Socle du thème clair/sombre, partagé mobile/web.
 * Logique pure : résolution de la préférence utilisateur en thème effectif,
 * validation d'une valeur stockée, cycle du bouton de bascule.
 */

/** Préférence choisie par l'utilisateur (persistée). */
export type ThemePreference = "light" | "dark" | "system";

/** Thème effectivement appliqué à l'UI. */
export type ResolvedTheme = "light" | "dark";

/**
 * Résout la préférence en thème effectif.
 * En mode « system », suit le thème de l'OS ; `system` peut être null/undefined
 * (useColorScheme() de react-native n'est pas toujours résolu) → repli sur « light ».
 */
export function resolveTheme(
  pref: ThemePreference,
  system: "light" | "dark" | null | undefined,
): ResolvedTheme {
  if (pref === "system") return system === "dark" ? "dark" : "light";
  return pref;
}

/** Valide une valeur lue depuis un stockage (SecureStore/localStorage). */
export function isThemePreference(v: unknown): v is ThemePreference {
  return v === "light" || v === "dark" || v === "system";
}

/** Cycle du bouton web : clair → sombre → système → clair. */
export function nextThemePreference(pref: ThemePreference): ThemePreference {
  if (pref === "light") return "dark";
  if (pref === "dark") return "system";
  return "light";
}
