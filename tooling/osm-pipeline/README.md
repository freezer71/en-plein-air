# Pipeline OSM — import des sentiers de France

Implémenté au jalon 2. Conteneur Docker exécuté sur le VPS (ou en local),
jamais dans le runtime de l'API. Écrit dans un schéma `staging` puis bascule
transactionnelle vers le schéma public.

## Étapes prévues

1. **Extraction** : `france-latest.osm.pbf` (Geofabrik, ~4,3 Go) →
   `osmium tags-filter -r r/route=hiking,foot` (+ relations `type=superroute`
   pour les GR nationaux).
2. **Import** : `osm2pgsql` v2 en mode flex (base : exemple officiel
   `flex-config/route-relations.lua`) → `MultiLineString` fusionnées
   (`ST_LineMerge`), superroutes résolues, déduplication.
3. **Altimétrie** : RGE ALTI 5 m (IGN, Licence Ouverte) en VRT GDAL,
   échantillonnage ~25 m le long du tracé, lissage à hystérésis ~10 m avant
   cumul du D+ (le bruit brut gonfle le dénivelé de 20 à 40 %). Fallback hors
   emprise : Copernicus GLO-30.
4. **Durée** : formule DIN 33466 (4 km/h à plat, 300 m D+/h, 500 m D-/h).
5. **Difficulté** : cotation FFRandonnée — Effort calculé (score IBP-like →
   5 niveaux) ; Technicité/Risque estimés depuis `sac_scale` /
   `trail_visibility`, corrigés par `trail_overrides`.
6. **Terrain offline** : contours (`gdal_contour` + `tippecanoe` → PMTiles par
   massif) et hillshade optionnel (`rio-rgbify`), envoyés sur l'Object Storage.
7. **Fréquence** : réimport complet mensuel (déclenché par un job River de
   l'API ou à la main).

## Licences

Base dérivée d'OpenStreetMap → ODbL : attribution et dump public obligatoires
(voir la page /donnees-osm du site). Les spots de bivouac et la réglementation
curés restent dans des tables indépendantes, hors périmètre share-alike.

Les données volumineuses (PBF, MNT, tuiles) vont dans `data/` (gitignoré).
