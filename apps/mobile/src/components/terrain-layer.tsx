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
 * Tuiles d'élévation terrarium (Mapzen, hébergées en open data par AWS).
 * Encodage « terrarium » : élévation = (R * 256 + G + B / 256) − 32768.
 */
const TERRARIUM_TILES =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

/**
 * Relief ombré (hillshade) teinté à l'identité topo de l'app + tamis sombre
 * du fond en thème sombre quand le fond n'a pas de variante sombre native
 * (Plan IGN). Sans relief, la vallée de Chamonix paraît plate — rédhibitoire
 * pour une app de montagne.
 *
 * Positionnement « sous le tracé » : ce composant est monté EN PREMIER parmi
 * les enfants de la carte, donc ses couches occupent le bas de la pile (juste
 * au-dessus du fond) et restent sous le tracé et le pointeur, montés ensuite.
 * Le relief et le tamis se pilotent par `visibility` plutôt que par montage
 * conditionnel : basculer le relief ne réordonne jamais la pile (il resterait
 * sinon au-dessus du tracé), et une couche masquée ne télécharge aucune tuile.
 */
export function TerrainLayer() {
  const reliefEnabled = useMapStyle((s) => s.reliefEnabled);
  const styleId = useMapStyle((s) => s.styleId);
  const scheme = useColorScheme();
  const dark = scheme === 'dark';

  if (!maplibre) return null;
  const { RasterDEMSource, Layer } = maplibre;

  // Plan IGN a déjà du modelé (estompage intégré) → exagération plus discrète
  // pour ne pas surcharger. Fond libre : relief plus marqué.
  const exaggeration = styleId === 'planIgn' ? 0.25 : 0.4;
  // Couleurs d'ombre/lumière NATIVES par défaut : toute couleur posée sur les
  // props hillshade-*-color fait crasher le pont iOS du wrapper 11.3.6
  // (« -[UIDeviceRGBColor count]: unrecognized selector » — constante comme
  // expression rgba). Le teintage identité (sapin/crème) attendra un correctif
  // amont ; l'exagération et l'ancrage suffisent à faire lire le relief.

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
        paint={{ 'background-color': 'rgba(10, 16, 12, 0.35)' }}
      />
      <RasterDEMSource
        id="terrain-dem"
        tileSize={256}
        maxzoom={15}
        encoding="terrarium"
        tiles={[TERRARIUM_TILES]}
        attribution="Terrain Tiles — Mapzen/AWS Open Data">
        <Layer
          id="hillshade"
          type="hillshade"
          layout={{ visibility: reliefEnabled ? 'visible' : 'none' }}
          paint={{
            'hillshade-exaggeration': exaggeration,
            'hillshade-illumination-anchor': 'map',
            // Pas de `hillshade-method` : le framework MapLibre iOS embarqué ne
            // connaît pas encore ce selector (crash doesNotRecognizeSelector).
          }}
        />
      </RasterDEMSource>
    </>
  );
}
