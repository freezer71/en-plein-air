import { useColorScheme } from '@/hooks/use-color-scheme';
import { hasDarkVariant, useMapStyle } from '@/lib/map-styles';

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
 * Estompage pré-calculé multidirectionnel de l'IGN (Géoplateforme, WMTS
 * ouvert) : tuiles noir pur + alpha gradué (transparentes en plaine) — un
 * calque d'ombres cartographique net, composé par simple raster-opacity.
 * Couverture France uniquement : hors de France le calque est transparent
 * (acceptable pour la V1 100 % française).
 */
const ESTOMPAGE_TILES =
  'https://data.geopf.fr/wmts?SERVICE=WMTS&VERSION=1.0.0&REQUEST=GetTile' +
  '&LAYER=ELEVATION.ELEVATIONGRIDCOVERAGE.SHADOW&STYLE=estompage_grayscale' +
  '&TILEMATRIXSET=PM_0_15&FORMAT=image/png&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}';

/**
 * Tuiles d'élévation terrarium (Mapzen, hébergées en open data par AWS).
 * Encodage « terrarium » : élévation = (R * 256 + G + B / 256) − 32768.
 * Servent uniquement au glow de crêtes du thème sombre (voir plus bas).
 */
const TERRARIUM_TILES =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

/**
 * Relief de la carte + tamis sombre du fond en thème sombre quand le fond n'a
 * pas de variante sombre native (Plan IGN). Sans relief, la vallée de
 * Chamonix paraît plate — rédhibitoire pour une app de montagne.
 *
 * Deux calques de relief, jamais visibles ensemble :
 * - fond clair : estompage IGN pré-calculé (le hillshade client MapLibre en
 *   méthode « standard » — seule dispo, `hillshade-method` crashe le natif —
 *   donne des masses grises baveuses) ;
 * - thème sombre sur fond libre : hillshade DEM très léger, dont le highlight
 *   blanc natif dessine un glow de crêtes sur le fond encre (l'estompage noir
 *   y serait invisible).
 *
 * Positionnement : les couches sont insérées SOUS l'habillage du fond (eaux,
 * routes, labels) via `beforeId` — sans lui, les couches runtime atterrissent
 * au sommet du style et l'ombrage salit tout. Contrat natif
 * (waitForLayerWithId) : un id absent du style courant = couche silencieusement
 * jamais affichée (warning Metro « layers were waited on but never added ») —
 * ces ids sont vérifiés sur les styles publiés, à re-vérifier si
 * OpenFreeMap/IGN renomment leurs couches. Le beforeId doit dépendre
 * exactement des mêmes entrées que l'URL du style (styleId + dark) : le natif
 * ne ré-insère la couche qu'à un rechargement de style.
 *
 * Le relief et le tamis se pilotent par `visibility` plutôt que par montage
 * conditionnel : basculer ne réordonne jamais la pile, et une couche masquée
 * ne télécharge aucune tuile.
 */
export function TerrainLayer() {
  const reliefEnabled = useMapStyle((s) => s.reliefEnabled);
  const styleId = useMapStyle((s) => s.styleId);
  const scheme = useColorScheme();
  const dark = scheme === 'dark';

  if (!maplibre) return null;
  const { RasterDEMSource, RasterSource, Layer } = maplibre;

  const beforeId =
    styleId === 'planIgn'
      ? 'oro - courbe et cuvette maitresse'
      : dark
        ? 'waterway'
        : 'waterway_tunnel';

  // Plan IGN reste un fond clair même en thème sombre (pas de variante
  // sombre native, il passe sous le tamis) : l'estompage y reste pertinent.
  const lightBase = !dark || styleId === 'planIgn';
  const showEstompage = reliefEnabled && lightBase;
  const showDarkGlow = reliefEnabled && !lightBase;

  // Opacité dégressive avec le zoom : ombres franches en vue vallée,
  // discrètes en vue sentier. Plan IGN a déjà ses teintes hypsométriques
  // → plus léger.
  const estompageOpacity: [number, number][] =
    styleId === 'planIgn'
      ? [
          [6, 0.4],
          [11, 0.3],
          [14, 0.22],
          [16, 0.15],
        ]
      : [
          [6, 0.75],
          [11, 0.6],
          [14, 0.45],
          [16, 0.3],
        ];

  // Fond clair sans variante sombre native (Plan IGN) : on le tamise pour
  // qu'il ne reste pas un rectangle éclatant au milieu d'une app sombre.
  const showDarkTint = dark && !hasDarkVariant(styleId);

  return (
    <>
      {/* Tamis sombre, monté en permanence au bas de la pile (piloté par
          visibility) pour rester sous le relief et le tracé. */}
      <Layer
        id="map-dark-tint"
        type="background"
        layout={{ visibility: showDarkTint ? 'visible' : 'none' }}
        // fixe : voile carto (scrim) qui assombrit un fond clair sans variante
        // sombre — teinte de rendu, pas un chrome d'UI ; hors tokens de thème.
        paint={{ 'background-color': 'rgba(10, 16, 12, 0.35)' }}
      />
      <RasterSource
        id="estompage"
        tileSize={256}
        maxzoom={15}
        tiles={[ESTOMPAGE_TILES]}
        attribution="© IGN — Géoplateforme">
        <Layer
          id="estompage-relief"
          type="raster"
          beforeId={beforeId}
          layout={{ visibility: showEstompage ? 'visible' : 'none' }}
          paint={{
            // Expressions numériques : chemin expressionWithMLNJSONObject
            // officiel, distinct du chemin couleur qui crashe.
            'raster-opacity': [
              'interpolate',
              ['linear'],
              ['zoom'],
              ...estompageOpacity.flat(),
            ],
            'raster-resampling': 'linear',
          }}
        />
      </RasterSource>
      <RasterDEMSource
        id="terrain-dem"
        tileSize={256}
        // 13 (et non 15, le max du jeu de tuiles) : les tuiles terrarium
        // z14-15 sont bruitées en Europe → moiré en bandes au sur-zoom ;
        // le ré-échantillonnage doux depuis z13 est plus lisse.
        maxzoom={13}
        encoding="terrarium"
        tiles={[TERRARIUM_TILES]}
        attribution="Terrain Tiles — Mapzen/AWS Open Data">
        <Layer
          id="hillshade"
          type="hillshade"
          beforeId={beforeId}
          maxzoom={17}
          layout={{ visibility: showDarkGlow ? 'visible' : 'none' }}
          paint={{
            // Très léger : seul le highlight blanc natif ressort sur le fond
            // encre. Couleurs par défaut obligatoires : toute couleur sur les
            // props hillshade-*-color crashe le pont iOS du wrapper 11.3.6
            // (« -[UIDeviceRGBColor count]: unrecognized selector »).
            'hillshade-exaggeration': [
              'interpolate',
              ['linear'],
              ['zoom'],
              6,
              0.1,
              11,
              0.07,
              14,
              0.05,
              16,
              0.03,
            ],
            'hillshade-illumination-anchor': 'map',
          }}
        />
      </RasterDEMSource>
    </>
  );
}
