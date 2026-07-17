/**
 * Packs de tuiles hors-ligne (MapLibre OfflineManager).
 *
 * API réelle vérifiée dans node_modules/@maplibre/maplibre-react-native :
 *   OfflineManager.createPack({ mapStyle, bounds, minZoom, maxZoom, metadata },
 *     progressListener, errorListener) → Promise<OfflinePack>
 *   OfflineManager.getPacks() / getPack(id) / deletePack(id) / invalidatePack(id)
 *   OfflineManager.setTileCountLimit(n) / addListener / removeListener
 *   OfflinePack.status() → { state, percentage, completedResourceSize, … }
 *   OfflinePack.resume() / pause() ; bounds au format plat [ouest,sud,est,nord].
 *
 * Le module natif n'existe pas dans Expo Go : chargement défensif, tout devient
 * inopérant (statut 'none') sans planter. L'état vit dans un store zustand
 * hors composant, donc un téléchargement survit au démontage de la fiche.
 */

import { useEffect, useMemo } from 'react';
import { create } from 'zustand';

import type { LatLng } from '@epa/core';
import type {
  OfflinePack,
  OfflinePackError,
  OfflinePackStatus,
} from '@maplibre/maplibre-react-native';
import { polylineBounds } from '@/features/trails/api';
import { MAP_STYLES, useMapStyle, type MapStyleId } from '@/lib/map-styles';

let maplibre: typeof import('@maplibre/maplibre-react-native') | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  maplibre = require('@maplibre/maplibre-react-native');
} catch {
  maplibre = null;
}
const OfflineManager = maplibre?.OfflineManager ?? null;

/** Zoom 9→14 : lisible à l'échelle du massif sans exploser le nombre de tuiles. */
const MIN_ZOOM = 9;
const MAX_ZOOM = 14;
/** Marge autour de l'emprise du tracé (degrés) pour cadrer large. */
const MARGIN_DEG = 0.02;
/** Plafond de tuiles sécurisant le stockage local (Conditions d'usage OFM/IGN). */
const TILE_COUNT_LIMIT = 6000;

export type PackStatus = 'none' | 'downloading' | 'complete' | 'error';

export interface PackInfo {
  slug: string;
  name: string;
  styleId: MapStyleId;
  status: PackStatus;
  percent: number;
  sizeBytes: number;
  /** Identifiant natif (connu après création / hydratation). */
  packId?: string;
}

function emptyPack(slug: string): PackInfo {
  return { slug, name: slug, styleId: 'openfreemap', status: 'none', percent: 0, sizeBytes: 0 };
}

interface OfflineStore {
  packs: Record<string, PackInfo>;
  hydrated: boolean;
  update: (slug: string, patch: Partial<PackInfo>) => void;
  removeLocal: (slug: string) => void;
  setAll: (packs: Record<string, PackInfo>) => void;
  setHydrated: (v: boolean) => void;
}

const useOfflineStore = create<OfflineStore>((set) => ({
  packs: {},
  hydrated: false,
  update: (slug, patch) =>
    set((s) => ({
      packs: { ...s.packs, [slug]: { ...(s.packs[slug] ?? emptyPack(slug)), ...patch } },
    })),
  removeLocal: (slug) =>
    set((s) => {
      const next = { ...s.packs };
      delete next[slug];
      return { packs: next };
    }),
  setAll: (packs) => set({ packs }),
  setHydrated: (v) => set({ hydrated: v }),
}));

let tileLimitSet = false;
function ensureTileLimit(): void {
  if (!tileLimitSet && OfflineManager) {
    OfflineManager.setTileCountLimit(TILE_COUNT_LIMIT);
    tileLimitSet = true;
  }
}

function progressHandler(slug: string) {
  return (pack: OfflinePack, status: OfflinePackStatus) => {
    const done = status.state === 'complete' || status.percentage >= 100;
    useOfflineStore.getState().update(slug, {
      packId: pack.id,
      status: done ? 'complete' : 'downloading',
      percent: Math.round(status.percentage),
      sizeBytes: status.completedResourceSize,
    });
  };
}

function errorHandler(slug: string) {
  return (_pack: OfflinePack, _error: OfflinePackError) => {
    useOfflineStore.getState().update(slug, { status: 'error' });
  };
}

/** Recense les packs natifs et réamorce le suivi des téléchargements en cours. */
async function hydrate(): Promise<void> {
  if (!OfflineManager) {
    useOfflineStore.getState().setHydrated(true);
    return;
  }
  try {
    const packs = await OfflineManager.getPacks();
    const map: Record<string, PackInfo> = {};
    for (const pack of packs) {
      const meta = pack.metadata as { slug?: string; name?: string; styleId?: MapStyleId };
      const slug = meta?.slug;
      if (!slug) continue;
      let percent = 100;
      let sizeBytes = 0;
      let status: PackStatus = 'complete';
      try {
        const st = await pack.status();
        percent = Math.round(st.percentage);
        sizeBytes = st.completedResourceSize;
        status = st.state === 'complete' || percent >= 100 ? 'complete' : 'downloading';
      } catch {
        // status() indisponible : on garde l'hypothèse « complet ».
      }
      map[slug] = {
        slug,
        name: meta?.name ?? slug,
        styleId: meta?.styleId ?? 'openfreemap',
        status,
        percent,
        sizeBytes,
        packId: pack.id,
      };
      // Reprise + réattache du listener si un pack était resté incomplet.
      if (status === 'downloading') {
        try {
          await OfflineManager.addListener(pack.id, progressHandler(slug), errorHandler(slug));
          void pack.resume();
        } catch {
          // Suivi non réamorçable : l'état reste consultable, sans progression.
        }
      }
    }
    useOfflineStore.getState().setAll(map);
  } catch {
    // Base offline illisible : on n'écrase pas l'état courant.
  }
  useOfflineStore.getState().setHydrated(true);
}

/** Lance le téléchargement du pack pour un sentier avec le fond de carte donné. */
async function downloadPack(
  slug: string,
  line: readonly LatLng[],
  name: string,
  styleId: MapStyleId,
): Promise<void> {
  if (!OfflineManager || line.length < 2) return;
  ensureTileLimit();
  const store = useOfflineStore.getState();
  store.update(slug, { slug, name, styleId, status: 'downloading', percent: 0, sizeBytes: 0 });

  const [[west, south], [east, north]] = polylineBounds(line as LatLng[]);
  // LngLatBounds attendu au format plat [ouest, sud, est, nord].
  const bounds: [number, number, number, number] = [
    west - MARGIN_DEG,
    south - MARGIN_DEG,
    east + MARGIN_DEG,
    north + MARGIN_DEG,
  ];

  try {
    await OfflineManager.createPack(
      {
        mapStyle: MAP_STYLES[styleId].url,
        bounds,
        minZoom: MIN_ZOOM,
        maxZoom: MAX_ZOOM,
        metadata: { slug, name, styleId },
      },
      progressHandler(slug),
      errorHandler(slug),
    );
  } catch {
    store.update(slug, { status: 'error' });
  }
}

/** Supprime le pack natif et l'entrée du store (retrouve l'id si besoin). */
async function removePack(slug: string): Promise<void> {
  const store = useOfflineStore.getState();
  const info = store.packs[slug];
  if (OfflineManager) {
    let id = info?.packId;
    if (!id) {
      try {
        const packs = await OfflineManager.getPacks();
        id = packs.find((p) => (p.metadata as { slug?: string })?.slug === slug)?.id;
      } catch {
        id = undefined;
      }
    }
    if (id) {
      try {
        OfflineManager.removeListener(id);
      } catch {
        // Aucun listener actif : sans conséquence.
      }
      try {
        await OfflineManager.deletePack(id);
      } catch {
        // Suppression native impossible : on nettoie tout de même le store.
      }
    }
  }
  store.removeLocal(slug);
}

/** Assure une hydratation unique (au premier usage d'un hook). */
function useHydration(): void {
  const hydrated = useOfflineStore((s) => s.hydrated);
  useEffect(() => {
    if (!hydrated) void hydrate();
  }, [hydrated]);
}

/**
 * État + actions du pack d'un sentier, robustes au démontage/remontage (l'état
 * réside dans le store module, pas dans le composant).
 */
export function useTrailPack(slug: string, line: readonly LatLng[], name: string) {
  const styleId = useMapStyle((s) => s.styleId);
  const info = useOfflineStore((s) => s.packs[slug]);
  useHydration();

  return {
    status: info?.status ?? ('none' as PackStatus),
    percent: info?.percent ?? 0,
    sizeBytes: info?.sizeBytes ?? 0,
    /** Fond de carte actif (pour le libellé du bouton). */
    styleId,
    download: () => void downloadPack(slug, line, name, styleId),
    remove: () => void removePack(slug),
  };
}

/** Liste des packs (téléchargés ou en cours) pour l'écran profil. */
export function useOfflinePacks() {
  const packs = useOfflineStore((s) => s.packs);
  useHydration();
  const list = useMemo(
    () => Object.values(packs).filter((p) => p.status === 'complete' || p.status === 'downloading'),
    [packs],
  );
  return {
    packs: list,
    remove: (slug: string) => void removePack(slug),
    refresh: () => void hydrate(),
  };
}
