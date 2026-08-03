import { isDistanceUnit, type DistanceUnit } from '@epa/core';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';

/**
 * Unité d'affichage des distances du guidage (km ou m), persistée.
 * Même pattern que theme-preference : état zustand en mémoire + persistance
 * best-effort (trousseau expo-secure-store sur natif, localStorage sur web).
 */

const STORAGE_KEY = 'epa.distanceUnit';

/** Lecture du stockage plateforme, best-effort (jamais bloquante). */
async function readStored(): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return globalThis.localStorage?.getItem(STORAGE_KEY) ?? null;
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(STORAGE_KEY);
}

/** Écriture du stockage plateforme, fire-and-forget. */
function writeStored(value: string): void {
  if (Platform.OS === 'web') {
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, value);
    } catch {
      // Ignoré : la bascule a déjà eu lieu, la persistance est un bonus.
    }
    return;
  }
  void SecureStore.setItemAsync(STORAGE_KEY, value).catch(() => {
    // Ignoré : ne jamais faire échouer la bascule sur une panne de stockage.
  });
}

interface DistanceUnitState {
  unit: DistanceUnit;
  hydrate: () => Promise<void>;
  /**
   * Choix explicite de l'unité (contrôle segmenté du tiroir Détails). Pas de
   * bascule aveugle : elle ne disait pas vers quoi elle basculait, et un tap
   * involontaire sur un chiffre changeait l'unité en douce.
   */
  setUnit: (unit: DistanceUnit) => void;
}

export const useDistanceUnit = create<DistanceUnitState>((set) => ({
  unit: 'km',

  hydrate: async () => {
    let stored: string | null = null;
    try {
      stored = await readStored();
    } catch {
      // Stockage indisponible : on reste en km, sans bloquer.
    }
    if (isDistanceUnit(stored)) set({ unit: stored });
  },

  setUnit: (unit: DistanceUnit) => {
    // 1) bascule instantanée de l'UI ; 2) persistance best-effort, sans attendre.
    set({ unit });
    writeStored(unit);
  },
}));
