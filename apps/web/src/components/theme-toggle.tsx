"use client";

import { nextThemePreference, type ThemePreference } from "@epa/core/theme";
import { useEffect, type ReactElement } from "react";

import { t } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";

/** Libellés localisés des trois préférences. */
const PREF_LABEL: Record<ThemePreference, string> = {
  light: t("settings.themeLight"),
  dark: t("settings.themeDark"),
  system: t("settings.themeSystem"),
};

/**
 * Icône SVG de la PRÉFÉRENCE courante (pas du thème résolu) : soleil = clair,
 * croissant de lune = sombre, cercle mi-plein « auto » = système. 18×18,
 * `stroke="currentColor"` (pas de librairie d'icônes dans le repo).
 */
const PREF_ICON: Record<ThemePreference, ReactElement> = {
  light: (
    <svg
      width={18}
      height={18}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  ),
  dark: (
    <svg
      width={18}
      height={18}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden>
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  ),
  system: (
    <svg
      width={18}
      height={18}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden>
      <circle cx="12" cy="12" r="9" />
      {/* Moitié gauche pleine → symbole « auto/contraste » du mode système. */}
      <path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor" stroke="none" />
    </svg>
  ),
};

/**
 * Bouton de bascule du thème : cycle clair → sombre → système. L'icône reflète
 * la PRÉFÉRENCE choisie. État par défaut « système » au 1er rendu (SSR +
 * client) → aucun mismatch d'hydratation ; `bootstrap()` recale ensuite depuis
 * le stockage.
 */
export function ThemeToggle() {
  const { preference, cycle, bootstrap } = useTheme();

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  const next = nextThemePreference(preference);
  const label = t("settings.themeToggle", {
    current: PREF_LABEL[preference],
    next: PREF_LABEL[next],
  });

  return (
    <button
      type="button"
      onClick={cycle}
      data-testid="theme-toggle"
      aria-label={label}
      title={label}
      className="inline-flex size-11 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-paper-sunken hover:text-ink">
      {PREF_ICON[preference]}
    </button>
  );
}
