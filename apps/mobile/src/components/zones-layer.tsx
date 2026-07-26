// Type-only (effacé à la compilation) : dépendance du wrapper MapLibre RN,
// résolue à la racine grâce au node-linker hoisted.
import type { ExpressionSpecification } from '@maplibre/maplibre-gl-style-spec';
import type { PressEventWithFeatures } from '@maplibre/maplibre-react-native';
import type { NativeSyntheticEvent } from 'react-native';

import {
  useZonesBivouac,
  type ZoneBounds,
  type ZoneFeatureProperties,
  type ZonesFeatureCollection,
} from '@/features/zones/api';
import { useZoneSelection } from '@/features/zones/selection';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useMapStyle } from '@/lib/map-styles';

/**
 * Le module natif MapLibre n'existe pas dans Expo Go : chargement défensif
 * (le composant est rendu comme enfant d'une carte, elle-même déjà gardée,
 * mais on reste robuste si importé ailleurs).
 */
let maplibre: typeof import('@maplibre/maplibre-react-native') | null = null;
try {
  maplibre = require('@maplibre/maplibre-react-native');
} catch {
  maplibre = null;
}

/**
 * Couleurs par statut — identiques au web (rendu carto, hors tokens de
 * thème) : rouge interdit, orange réglementé, gris aire d'adhésion.
 */
export const ZONE_COLORS = {
  interdit: '#c0392b',
  reglemente: '#e67e22',
  info: '#6b7280',
} as const;

const STATUT_COLOR_EXPRESSION: ExpressionSpecification = [
  'match',
  ['get', 'statut'],
  'interdit',
  ZONE_COLORS.interdit,
  'reglemente',
  ZONE_COLORS.reglemente,
  ZONE_COLORS.info,
];

const EMPTY_COLLECTION = {
  type: 'FeatureCollection' as const,
  features: [],
};

/** Ordre d'affichage des zones touchées : la contrainte la plus forte en
    premier — c'est elle qui décide de la légalité du bivouac ce soir-là. */
const STATUT_RANG: Record<ZoneFeatureProperties['statut'], number> = {
  interdit: 0,
  reglemente: 1,
  info: 2,
};

/**
 * Zones réglementées bivouac (polygones INPN servis par l'API), à monter en
 * enfant d'une carte APRÈS TerrainLayer et AVANT le tracé du sentier — les
 * couches runtime s'empilent dans l'ordre de montage.
 *
 * Comme le relief : monté en permanence et piloté par `visibility` (basculer
 * ne réordonne jamais la pile) ; couche masquée = aucun appel réseau (le
 * hook est gated par `zonesEnabled`).
 *
 * `data` : FeatureCollection déjà chargée par l'écran porteur (guidage, qui a
 * besoin des zones pour son propre affichage) — la fournir coupe le self-fetch
 * et évite un second GET de la même emprise. Omise (`undefined`) : la couche
 * fetche elle-même, comme l'Explorer.
 */
export function ZonesLayer({
  bounds,
  data: providedData,
}: {
  bounds: ZoneBounds | null;
  data?: ZonesFeatureCollection | null;
}) {
  const zonesEnabled = useMapStyle((s) => s.zonesEnabled);
  const dark = useColorScheme() === 'dark';
  // Hooks toujours appelés : c'est le bbox null qui coupe le réseau (contrat de
  // `useZonesBivouac`), pas un appel conditionnel.
  const selfFetch = providedData === undefined;
  const { data: fetched } = useZonesBivouac(
    selfFetch ? bounds : null,
    zonesEnabled && selfFetch,
  );
  const data = providedData ?? fetched;
  const openZoneInfo = useZoneSelection((s) => s.open);

  /**
   * Appui sur un polygone : le natif ne fait le hit-test que sur les sources
   * munies d'un `onPress`, donc le tracé du sentier ne masque jamais les zones.
   */
  const handlePress = (event: NativeSyntheticEvent<PressEventWithFeatures>) => {
    // Dédoublonnage par id : la hitbox native (44 × 44 pt) attrape presque
    // toujours le MÊME polygone deux fois, via sa couche fill et sa couche line.
    const parZone = new Map<string, ZoneFeatureProperties>();
    for (const feature of event.nativeEvent.features) {
      // GeoJSON.Feature type les properties en sac générique : la forme réelle
      // est celle servie par l'API (schéma ZoneBivouac).
      const props = feature.properties as ZoneFeatureProperties | null;
      if (!props?.id) continue;
      parZone.set(props.id, props);
    }
    // Appui sans zone exploitable (bord de polygone, feature sans properties) :
    // on ne montre pas une feuille vide.
    if (parZone.size === 0) return;
    // On garde TOUTES les zones sous le doigt, pas seulement la plus
    // restrictive : le long d'une limite (cœur de parc contre aire d'adhésion,
    // réserve chevauchant un parc) deux périmètres se touchent, et n'en
    // afficher qu'un mentirait par omission sur ce qui s'applique au bivouac.
    const zones = [...parZone.values()].sort(
      (a, b) => STATUT_RANG[a.statut] - STATUT_RANG[b.statut],
    );
    openZoneInfo(zones);
  };

  if (!maplibre) return null;
  const { GeoJSONSource, Layer } = maplibre;

  const visibility = zonesEnabled ? ('visible' as const) : ('none' as const);

  return (
    <GeoJSONSource
      id="zones-bivouac"
      data={zonesEnabled && data ? data : EMPTY_COLLECTION}
      onPress={handlePress}>
      <Layer
        id="zones-bivouac-fill"
        type="fill"
        layout={{ visibility }}
        paint={{
          // Expression match sur le statut : chemin JSON officiel du wrapper
          // (mêmes précautions que les expressions du relief).
          'fill-color': STATUT_COLOR_EXPRESSION,
          'fill-opacity': dark ? 0.25 : 0.18,
        }}
      />
      <Layer
        id="zones-bivouac-line"
        type="line"
        layout={{ visibility }}
        paint={{
          'line-color': STATUT_COLOR_EXPRESSION,
          'line-width': 1.5,
          'line-opacity': 0.5,
        }}
      />
    </GeoJSONSource>
  );
}
