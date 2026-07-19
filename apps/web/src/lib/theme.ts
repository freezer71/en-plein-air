"use client";

import {
  isThemePreference,
  nextThemePreference,
  resolveTheme,
  type ResolvedTheme,
  type ThemePreference,
} from "@epa/core/theme";
import { create } from "zustand";

/**
 * Thème clair/sombre manuel côté web. La préférence est persistée en
 * localStorage (préfixe `epa.`), le thème effectif est matérialisé dans le DOM
 * via l'attribut RÉSOLU `data-theme` sur <html> — voir `theme-script.tsx`
 * (anti-FOUC) et la palette de `globals.css`. Le mode « système » n'existe
 * jamais dans le DOM : il est résolu en clair/sombre à chaque application.
 */

const STORAGE_KEY = "epa.theme";

/**
 * Thème effectif tel qu'il est ACTUELLEMENT dans le DOM. Seule source fiable
 * AVANT `bootstrap()` : le store part sur ses valeurs neutres au 1er rendu,
 * mais le script anti-FOUC a déjà posé `data-theme`. Garde SSR → « light ».
 */
export function resolvedThemeFromDom(): ResolvedTheme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

/** Préférence stockée, validée ; « system » par défaut (ou stockage illisible). */
function storedPreference(): ThemePreference {
  if (typeof window === "undefined") return "system";
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (isThemePreference(raw)) return raw;
  } catch {
    // Stockage indisponible (navigation privée) : on retombe sur « system ».
  }
  return "system";
}

/** Thème de l'OS via matchMedia. Garde SSR → « light ». */
function systemScheme(): "light" | "dark" {
  if (typeof window === "undefined" || !window.matchMedia) return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

/** Matérialise un thème effectif dans le DOM (attribut toujours résolu). */
function applyResolved(resolved: ResolvedTheme): void {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = resolved;
  }
}

// Le listener système ne doit être attaché qu'UNE fois, même si `bootstrap()`
// est rappelé (React Strict Mode monte deux fois les effets en dev).
let systemListenerAttached = false;

interface ThemeState {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  bootstrap: () => void;
  setPreference: (pref: ThemePreference) => void;
  cycle: () => void;
}

export const useTheme = create<ThemeState>((set, get) => ({
  // État neutre (SSR + 1er rendu client) : aligné sur les défauts du script
  // anti-FOUC → aucun mismatch d'hydratation à corriger.
  preference: "system",
  resolved: "light",

  bootstrap: () => {
    // Synchronise le store sur la réalité : préférence stockée + thème déjà
    // posé dans le DOM par le script anti-FOUC.
    set({ preference: storedPreference(), resolved: resolvedThemeFromDom() });

    if (
      systemListenerAttached ||
      typeof window === "undefined" ||
      !window.matchMedia
    ) {
      return;
    }
    systemListenerAttached = true;
    window
      .matchMedia("(prefers-color-scheme: dark)")
      .addEventListener("change", (e) => {
        // Ne suit l'OS qu'en mode « système » : sinon l'utilisateur a forcé un
        // thème et le changement système ne doit rien altérer.
        if (get().preference !== "system") return;
        const resolved: ResolvedTheme = e.matches ? "dark" : "light";
        applyResolved(resolved);
        set({ resolved });
      });
  },

  setPreference: (pref) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, pref);
    } catch {
      // Stockage indisponible (navigation privée) : choix non persisté.
    }
    const resolved = resolveTheme(pref, systemScheme());
    applyResolved(resolved);
    set({ preference: pref, resolved });
  },

  cycle: () => {
    get().setPreference(nextThemePreference(get().preference));
  },
}));
