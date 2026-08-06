# Carte catalogue par emprise (bbox) — les sentiers suivent la vue

Date : 2026-08-06
Statut : validé (brainstorming), en attente de plan d'implémentation

## Problème

Avec 4 045 sentiers en prod, les cartes catalogue restent quasi vides au
dézoom : la carte web `/sentiers` n'affiche que la page courante de la
liste (24 sentiers, autour de Chamonix par défaut) et ne recharge jamais
selon la vue ; l'onglet Explorer mobile suit la carte mais via
`near`+`radius`, plafonné serveur à 100 km. L'API n'offre aucune requête
de sentiers par emprise.

## Décisions actées

- **API** : `GET /v1/trails` accepte `bbox=minLng,minLat,maxLng,maxLat`
  (WGS84). Mode bbox : réponse plafonnée à **250 sentiers, triés par
  longueur décroissante** (les grands itinéraires émergent au dézoom),
  `nextOffset` toujours `null` (pas de pagination). `bbox` est exclusif
  avec `near` (400 `invalid_bbox` si les deux) et ignore `offset` ;
  `q`/`effort` restent combinables. Pas de plafond de surface : le LIMIT
  borne le coût (ST_Intersects sur `geom_simplified`, index GIST). Mêmes
  règles de visibilité que la liste (public, non supprimé, auteurs
  masqués exclus). Validation : 4 nombres finis, ouest < est, sud < nord,
  bornes WGS84 — sinon 400 `invalid_bbox`. Cycle contrat complet :
  `openapi.yaml` → handler Go → `pnpm --filter @epa/api-client generate`
  → commit du `schema.d.ts`.
- **Web** (`apps/web`) : nouvelle couche `trails-bbox-layer.ts` sur la
  carte de `/sentiers` — à chaque `moveend` (débouncé 400 ms), une seule
  requête bbox de la vue courante **remplace** la source (pas de tuiles ni
  de cache : réponses ~40 Ko max, la simplicité prime). Rendu en calque
  `circle` (couleur = effort, littéraux WebGL), sous les pilules de la
  page courante ; les sentiers déjà en pilule sont exclus du calque
  (dédup par id). Clic sur un point → même infobulle + tracé que les
  pilules (réutiliser `selectTrail`). Annulation des requêtes obsolètes
  (AbortController), échec réseau silencieux (retenté au prochain
  déplacement).
- **Mobile** (`apps/mobile`) : dans `ExploreMap`, nouvelle source
  `viewport-trails` (`ShapeSource` + calque `circle`) alimentée par un
  hook `useViewportTrails(bounds)` dans `features/trails/api.ts`
  (débounce 400 ms, remplace à chaque emprise). Points sous les pilules,
  dédup par id avec les pilules, tap → `onSelect` du sentier. La liste et
  son mécanisme `near`+`radius` (offline-first, `use-loadable`) sont
  inchangés ; la couche d'emprise est un confort en ligne, non mise en
  cache hors-ligne.

## Ce que ça règle

Au dézoom France/Europe, la carte montre jusqu'à 250 sentiers de la vue —
d'abord les GR et grandes itinérances — et s'affine en zoomant. Le
comportement liste (web) et recherche-suit-la-carte (mobile) ne change pas.

## Tests

- Go, unitaires handler : parse bbox (formes invalides → 400
  `invalid_bbox`), exclusivité near+bbox, `q`/`effort` combinés.
- Go, intégration store : requête bbox → seuls les sentiers publics de
  l'emprise, tri longueur décroissante, plafond respecté, trace privée
  exclue.
- Fronts : pas de test runner (conventions du repo) — vérification en
  conditions réelles via les skills scoped `apps/web:verify` et
  `apps/mobile:verify` (dézoom au niveau France → des centaines de
  points, clic/tap → fiche).

## Exclusions volontaires (YAGNI)

- Pas de tuiles ni de cache côté client (réponses légères ; à
  reconsidérer si le volume décuple).
- Pas de clustering de marqueurs.
- Pas de couche d'emprise sur d'autres cartes (fiche sentier, trips).
- Pas de cache offline de la couche d'emprise mobile.
