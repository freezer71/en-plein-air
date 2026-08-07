# Carte /sentiers — plan d'implémentation : pilules au zoom, liste qui suit la carte, filtres discriminants

## Contexte

Depuis l'import des 4 045 sentiers réels, l'utilisateur constate : (1) la couche d'emprise n'affiche que des points anonymes là où il attend des pilules « x,x km » ; (2) la carte et la liste web sont désynchronisées (la liste reste figée sur le lieu recherché pendant que la carte se balade — le mobile, lui, suit déjà la carte) ; (3) « trop de choix pour faire un vrai choix » : le seul filtre discriminant est l'effort. Décisions produit actées avec l'utilisateur : pilules étiquetées au zoom serré (web+mobile), **la liste web suit automatiquement la carte** (pas de bouton « cette zone »), et quatre nouveaux filtres : distance, durée, dénivelé, boucle.

## Décisions de design (vérifiées sur le code et la base réelle)

- **Params API** : `lmin`/`lmax` (m), `dmin`/`dmax` (min), `amin`/`amax` (m D+), `loop` (bool). Codes 400 : `invalid_length`, `invalid_duration`, `invalid_ascent`, `invalid_loop`. Bornes NULL en base (durée/D+) exclues par un filtre borné (comportement SQL naturel, documenté openapi).
- **`is_loop`** : colonne **générée STORED** (migration goose `0014`) — `ST_DistanceSphere(start, end) <= 500` sur la géométrie `ST_LineMerge`-ée (fonctions toutes IMMUTABLE, vérifié sur imresamu/postgis:17-3.5 ; seuil 500 m mesuré : médiane 0 m, p75≈288 m sur les données réelles). Suit `geom` sur les 3 sites d'écriture (importer INSERT + ON CONFLICT, InsertManual admin/GPX) et backfill les 4 045 lignes à la migration. Limitation v1 assumée : un pur aller-retour est classé boucle.
- **Tranches UI** (single-select par dimension, partagées via `@epa/core`) : distance <5/5-10/10-20/>20 km ; durée <2/2-4/4-8/>8 h ; D+ <300/300-800/800-1500/>1500 m ; boucle oui/off. L'URL web porte les params API verbatim (`?lmin=5000&lmax=10000`).
- **Sync carte→liste (web)** : au `moveend` avec `e.originalEvent` (geste utilisateur seulement), débounce 600 ms → `router.replace` avec `near=<centre>`, `radius=<demi-diagonale clampée 1-100 km>` (`haversineDistance` de `@epa/core`), `lieu:null`, `page:null`. Garde d'idempotence (`lastAppliedNear`) → boucle de rechargement structurellement impossible. Convention : **`radius` n'est écrit que par la carte** ⇒ sous-titre `t("trails.inThisArea")` (« Dans cette zone ») quand présent.
- **Pilules carto** : couches points `maxzoom:10`, couche `symbol` `minzoom:10` — `icon-image` capsule par effort + `icon-text-fit:"both"`, `text-field` = label précalculé `formatKmValue(lengthM)+" km"` (`packages/core/src/format/index.ts:33`, virgule FR), `symbol-sort-key` = -lengthM (les longs gagnent la place), pas de `text-allow-overlap`. **Fontes vérifiées** : web = helper `pickTextFont(map)` (scan du style ; liberty sert « Noto Sans Bold », Plan IGN « Source Sans Pro Bold ») ; mobile = `mapLabelFont(styleId)` dans `src/lib/map-styles.ts`. Images : web = 5 capsules canvas stretchables (`map.addImage` + stretchX/content, ré-ajoutées à chaque `style.load`) ; mobile = 5 PNG `assets/images/pilule-effort-1..5.png` (le wrapper RN 11.3.6 ne supporte pas stretchX — vérifié dans ses typings).
- **Amendement au design de l'agent** : la couche d'emprise reçoit AUSSI les filtres `effort` et `q` actifs (l'API les supporte déjà en mode bbox ; la revue finale du chantier bbox avait noté l'incohérence). La plomberie `setFilters` les transporte tous.

## Tâches (chaque tâche = commit vert : tests Go + typecheck)

### Phase A — API + DB (TDD Go)

### Task 1 : Migration 0014 + `isLoop` exposé. `services/api/migrations/0014_trails_is_loop.sql` (colonne générée ci-dessus, Down = DROP) ; `store_pg.go` : `Summary.IsLoop bool` + `t.is_loop` dans `summaryColumns` — ATTENTION aux scans positionnels à mettre à jour en synchro : `scanSummary`, le Scan de `ListSaved`, les SELECT de `GetBySlug`/`GetMine` ; openapi `TrailSummary.isLoop` (required) + `pnpm --filter @epa/api-client generate` + commit `schema.d.ts`. Tests d'abord : sentier fermé inséré dans le test (PAS dans `fixturesSQL` — des tests existants assertent `len==2`), `TestListExposesIsLoop`, `TestGetBySlugExposesIsLoop`, importer `TestUpsertTrailComputesIsLoop` (upsert fermé→true puis ré-upsert ouvert→false : prouve le suivi de l'ON CONFLICT).

### Task 2 : Filtres dimensionnels dans le store. `ListParams` + `Length/Duration/Ascent IntRange{Min,Max}` (0 = sans borne) + `Loop *bool` ; fragment WHERE ajouté aux **3 branches** SQL (recalage soigneux des `$n` — point d'erreur n°1 ; `*bool` nil → NULL via pgx). Tests d'abord sur les 3 branches + cas `duration_est_min NULL` exclu par `dmax`.

### Task 3 : Handler + validation. Helper `parseRange(q,"lmin","lmax","invalid_length")` (Atoi ≥0, min≤max) ×3 + `loop` via `ParseBool` → 400 codes dédiés ; openapi : 7 params documentés FR + codes 400 ; regen client + commit. Tests table-driven (invalides + combinaisons near/bbox/effort).

### Phase B — Carte web stable puis sync (le morceau délicat)

### Task 4 : Refactor `catalogue-map.tsx` : carte créée UNE fois. Effet 1 `[]` : création (motif setTimeout anti-StrictMode conservé) + contrôles + `TrailsBBoxLayer` + `style.load`. Effet 2 `[trails]` : mise à jour IMPÉRATIVE des pilules DOM (extraire `buildMarkers`), `layer.setExcludeIds(ids)` (nouveau setter), `fitBounds` seulement si `!initialFitDone.current`. `page.tsx` : garder la carte montée quand `trails.length === 0` (sinon un pan sans résultat démonte la carte). Pourquoi la boucle meurt : une réponse SSR ne touche que `trails`, jamais la caméra.

### Task 5 : `moveend` → URL + sous-titre. Dans `catalogue-map.tsx` (envelopper dans `<Suspense>` pour `useSearchParams` ; reprendre le piège `paramsRef` documenté dans `trail-filters.tsx:31-35`) : handler du design ci-dessus + effet `[params.get("near")]` pour le recentrage externe (`easeTo` programmatique → pas de réécriture). `lib/api.ts` : `radius` transmis à `listTrails` ; `page.tsx` : sous-titre `inThisArea` + `radius` passé à `Pagination` ; `trail-filters.tsx` : `nearMe = has(near) && !has(lieu) && !has(radius)`, `selectPlace`/`toggleNearMe` posent `radius:null` ; i18n `trails.inThisArea`.

### Phase C — Pilules étiquetées

### Task 6 : Web `trails-bbox-layer.ts`. Properties + `label`/`effort`/`lengthM` ; couches points `maxzoom:10` ; couche `epa-bbox-trails-pills` symbol `minzoom:10` (design ci-dessus) ; `addPillImages(map)` (canvas, `pixelRatio:2`) appelé au `style.load` AVANT `createLayers` ; handlers click/hover dupliqués sur la couche pills.

### Task 7 : Mobile `explore-map.tsx`. 5 PNG capsule dans `assets/images/` + enregistrés dans `<Images>` ; properties + `label`/`lengthM` ; `maxzoom={10}` sur halo/dots + couche symbol `minzoom={10}` inconditionnelle (pas le piège des `key` conditionnels documenté dans le fichier) ; `mapLabelFont(styleId)` dans `map-styles.ts` ; le `onPress` de la source couvre déjà la nouvelle couche.

### Phase D — Filtres UI

### Task 8 : Tranches partagées + i18n. `packages/core/src/trail-filters/` : `LENGTH_RANGES`/`DURATION_RANGES`/`ASCENT_RANGES` (`{key,min?,max?}`) + test vitest (bornes contiguës) ; i18n : `trails.lengthRanges|durationRanges|ascentRanges` (tableaux index-alignés, motif `effortLabels`), `filterDistance|filterDuration|filterAscent|filterLoop`.

### Task 9 : Web. `trail-filters.tsx` : composant local `RangeChips` single-select (re-tap = off) par dimension + chip Boucle, via le `navigate(patch)` existant ; `lib/api.ts` + `page.tsx` + `Pagination` : passe-plat des 7 params ; `trails-bbox-layer.ts` : `constructor({excludeIds, onPick, filters})` + `setFilters(f)` (stocke + `loadViewport()`) — **inclure aussi `effort` et `q` actifs** (amendement) ; `catalogue-map.tsx` : effet `[filtersKey]` → `setFilters`.

### Task 10 : Mobile. `TrailQuery` étendu (`lengthMin…loop`) ; `fetchTrails`/`fetchTrailsBBox`/`useViewportTrails(bounds, filters)` ; **PIÈGE : étendre `queryKey` ET `cacheKey` de `use-paginated-trails.ts:65-66`** sinon la page 0 ne se recharge pas au changement de filtre ; `index.tsx` : état `ranges`+`loop`, seconde rangée de chips dans `SearchHeader` (testIDs `chip-length-0..3` etc.), `ExploreMap` reçoit `filters` ; appliquer aussi les tranches au filtre client du mode favoris (`isLoop` désormais dans `TrailSummary`).

## Vérification

- **Go** : `make db-reset` (rejoue 0014 avec backfill) puis `make test-integration` (`-p 1` obligatoire) ; contrôle SQL : `SELECT count(*) FILTER (WHERE is_loop) FROM trails;` (attendu : ~400+ boucles sur 537 en local).
- **Web** (skill `apps/web:verify`, dev server + navigateur) : déplacer la carte → URL `near+radius` après ~600 ms, liste rechargée, carte immobile (pas de re-fitBounds ni boucle) ; pagination → carte immobile ; choisir un lieu → la carte glisse ; zone vide → carte toujours montée ; zoom ≥ 10 → pilules carto « x,x km » (fond libre ET IGN, clair/sombre) ; chip « 5-10 km » → liste ET couche d'emprise filtrées ; URL pré-filtrée en SSR.
- **Mobile** (skill `apps/mobile:verify`, Maestro) : chips distance/durée/boucle filtrent la liste (vérifier les longueurs réelles des sentiers seedés avant d'écrire les assertions) ; captures des pilules au zoom serré (couches carto invisibles pour l'accessibilité → assertions par screenshot).
- **CI locale** : `pnpm typecheck && pnpm test` + fraîcheur `schema.d.ts` (`git diff --exit-code`).

## Hors scope explicite

Distinction boucle vs aller-retour ; index DB dédiés ; clustering/tuiles vectorielles ; persistance des filtres mobile entre sessions ; carte sur layout web < lg (masquée) ; migration des sous-titres existants en dur.

## Ordre

T1→T2→T3 (contrat d'abord — le client régénéré conditionne le typecheck), T4→T5, T6/T7 (après T4), T8→T9→T10 (après T3+T4). Exécution recommandée : worktree + sous-agents par tâche avec revue, comme les chantiers précédents.
