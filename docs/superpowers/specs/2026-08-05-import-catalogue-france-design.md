# Import du catalogue France — sentiers réels des grands massifs

Date : 2026-08-05
Statut : validé (brainstorming), en attente de plan d'implémentation

## Problème

La prod ne contient que 9 sentiers : 8 relations OSM autour de Chamonix
(seed pilote du jalon 1) et 1 trace GPX utilisateur. Le catalogue n'est pas
crédible (couverture minuscule) et la qualité des données est douteuse :
dénivelés issus d'un MNT ~90 m (Open-Meteo), refs techniques affichées
(« RW10 »), durées peu vraisemblables. Ce chantier est le « vrai pipeline
France » annoncé comme jalon 2 dans `cmd/seed/main.go`.

## Objectif

Remplir la prod avec des sentiers réels issus d'OSM sur les six grands
massifs français, avec une barre de qualité qui rend le catalogue crédible,
et un pipeline relançable (reprise sur interruption, rafraîchissement
périodique manuel).

## Décisions actées

- **Périmètre** : Alpes, Pyrénées, Corse, Massif central, Vosges, Jura —
  bboxes déclarées en code, extensibles plus tard.
- **Types de sentiers** : relations OSM `route=hiking` de 3 à 80 km —
  randos à la journée et étapes/sections de GR telles que découpées dans
  OSM. Pas d'assemblage de superroutes (GR complets).
- **Approche** : pipeline hybride en ligne — Overpass par tuiles pour les
  sentiers et cours d'eau, altimétrie IGN Géoplateforme, POI WFS IGN
  (existant), caches disque avec reprise.
- **Exécution** : commande lancée depuis la machine de dev contre le TCP
  proxy Railway (comme le seed actuel). Pas de job cloud.

## Architecture

### Nouvelle commande `cmd/import-trails`

Remplace `cmd/seed` (supprimé — son rôle pilote est terminé ; la doc
`deploy/RAILWAY.md` §5 est mise à jour).

```
DATABASE_URL=postgres://… go run ./cmd/import-trails [-massifs alpes,vosges,…] [-cache <dir>]
```

- `-massifs` : sous-ensemble des six massifs (défaut : tous).
- `-cache` : répertoire de cache/reprise (défaut : `.import-cache/`,
  ignoré par git).

### Flux de données

1. **Découpage en tuiles** : chaque bbox de massif est découpée en tuiles
   d'environ 0,5°. Par tuile, une requête Overpass
   `relation["route"="hiking"]["name"](bbox)` avec géométrie (`out body
   geom`), à 1 req/s, backoff exponentiel sur 429/504, User-Agent
   identifiable. Réponse mise en cache sur disque. Les relations vues dans
   plusieurs tuiles sont dédoublonnées par id OSM.
2. **Filtres qualité** (avant toute écriture) :
   - nom obligatoire et « humain » : rejet des noms type code
     (`r450-le-hohneck…`, tout-minuscule-avec-tirets, refs seules) ;
   - longueur 3–80 km après assemblage ;
   - tracé continu via `seed.StitchWays` existant — rejet sinon ;
   - vraisemblance : rejet si dénivelé positif moyen > ~250 m/km
     (artefact GPS ou données corrompues).
3. **Altimétrie** : client IGN Géoplateforme
   (`https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json`,
   ressource `ign_rge_alti_wld`, précision ~1–5 m), lots de 150 points,
   ~5 req/s, retry avec backoff. Remplace Open-Meteo. Échantillonnage
   100 m, calculs existants conservés : montée/descente avec hystérésis
   10 m, durée DIN 33466, niveau d'effort, profil 100 points. Réponses
   mises en cache par relation.
4. **Métadonnées** : `ref` conservée uniquement si elle ressemble à un
   vrai itinéraire (motifs `GR`, `GRP`, `GT…`, `PR`, `HRP`, `TMB`…) —
   sinon NULL (les « RW10 » disparaissent de l'UI). Le tag OSM
   `description` (souvent francophone) alimente `trails.description`
   quand il est présent.
5. **Enrichissement** : `ComputeBivouacSpots` et `ComputeTrailPois`
   existants, inchangés dans leurs calculs. Les cours d'eau passent par un
   nouveau décorateur de `WaterwayFetcher` avec cache disque par tuile de
   0,25° : une requête Overpass par tuile au lieu d'une par sentier. POI :
   WFS IGN existant, throttlé comme aujourd'hui. L'enrichissement reste
   best-effort : un échec n'interrompt pas l'import du sentier.
6. **Écriture** : upsert par `osm_relation_id` (SQL existant du seed,
   déplacé dans le pipeline). Les traces utilisateurs (`owner_id` non
   NULL) ne sont jamais touchées.
7. **Purge** : en fin de run réussi, les sentiers catalogue
   (`owner_id IS NULL`, `osm_relation_id IS NOT NULL`) situés dans les
   bboxes des massifs couverts par ce run mais absents du nouvel import
   sont soft-supprimés (`deleted_at = now()`). Réversible ; les FK
   (favoris, trips, checkpoints) ne cassent pas.

### Reprise et relance

Répertoire de cache local contenant : réponses Overpass par tuile,
réponses altimétrie par relation, cours d'eau par tuile, et un marqueur
« terminé » par relation (hash de la géométrie en entrée). Une relance
après coupure saute tout ce qui est déjà fait ; une relance des semaines
plus tard avec un cache vidé rafraîchit le catalogue (upsert + purge).

### Volumes et durée attendus

~6 000–10 000 sentiers retenus sur les six massifs. Par sentier : 1 à 6
requêtes altimétrie (lots de 150 points ; 1 lot pour 12 km typiques, 6
pour une étape de 80 km), 1–2 requêtes WFS POI, cours d'eau amortis par
tuile. Run complet : de l'ordre d'une nuit.

## Gestion d'erreurs

- Overpass 429/504 : backoff exponentiel puis abandon de la tuile avec log
  (reprise possible au run suivant) — jamais d'abandon global.
- Altimétrie indisponible : sentier sauté (loggé), pas d'écriture
  partielle sans profil.
- Enrichissement (eau, POI) : best-effort, comme aujourd'hui — échec loggé,
  POI existants conservés plutôt qu'effacés.
- Purge exécutée seulement si le run couvre entièrement les massifs
  demandés (aucune tuile abandonnée) — sinon elle est sautée avec un
  avertissement, pour ne pas soft-supprimer des sentiers à cause d'une
  panne amont.

## Tests

Unitaires (patterns existants : base URL surchargée + `httptest`) :
- nettoyage des refs (`GR 20` gardé, `RW10` → NULL) ;
- filtre de noms « code » ;
- découpage en tuiles + dédoublonnage inter-tuiles ;
- client altimétrie IGN (lots, erreurs, retry) ;
- décorateur cache des cours d'eau (fake : une seule requête amont pour
  deux sentiers voisins) ;
- borne de vraisemblance des dénivelés.

Intégration (gated `TEST_DATABASE_URL`) : upsert + purge — un sentier
catalogue absent du nouvel import est soft-supprimé, une trace utilisateur
jamais, un sentier ré-importé garde son id.

Vérification en conditions réelles :
1. `-massifs vosges` contre la DB locale, contrôle visuel dans l'app web ;
2. même run contre la prod via le TCP proxy Railway ;
3. run complet des six massifs (nuit).

## Exclusions volontaires (YAGNI)

- Pas d'assemblage de superroutes (GR complets multi-étapes).
- Pas de nouvelle colonne, pas de changement d'API ni d'`openapi.yaml`
  (donc pas de régénération du client TS).
- Pas de re-sync planifié : relance manuelle documentée dans RAILWAY.md.
- Pas de notes de technicité/risque.
- Pas de couverture hors massifs (littoral, plaines) — extensible en
  déclarant de nouvelles bboxes.
