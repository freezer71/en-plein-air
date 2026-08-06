# Carte catalogue par emprise (bbox) — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** Les cartes catalogue (web `/sentiers`, onglet Explorer mobile) affichent les sentiers de la vue courante via un nouveau mode `bbox` de `GET /v1/trails` (plafond 250, tri longueur décroissante).

**Architecture :** Paramètre `bbox` sur l'endpoint liste existant (`ST_Intersects` sur `geom_simplified`), exclusif avec `near`, sans pagination. Côté fronts : refetch-and-replace débouncé au `moveend` — calque `circle` léger sous les marqueurs-pilules existants, dédup par id, clic/tap → même sélection que les pilules. Pas de tuiles ni cache client (réponses ≤ ~40 Ko).

**Tech stack :** Go 1.26 + pgx/PostGIS, openapi-fetch (client généré), maplibre-gl (web), @maplibre/maplibre-react-native (mobile).

**Spec :** `docs/superpowers/specs/2026-08-06-carte-catalogue-bbox-design.md`

## Global Constraints

- Tout en français (commentaires, messages d'erreur, logs).
- Cycle contrat obligatoire : `services/api/openapi.yaml` d'abord, puis `pnpm --filter @epa/api-client generate`, committer `packages/api-client/src/schema.d.ts` régénéré. Ne jamais l'éditer à la main.
- Tests Go : `cd services/api && go test ./internal/trails/` (intégration gated `TEST_DATABASE_URL=postgres://epa:epa@localhost:54322/epa_test`, DB locale déjà démarrée). `apps/web` et `apps/mobile` n'ont pas de test runner : vérification par `pnpm typecheck` puis skills scoped `apps/web:verify` / `apps/mobile:verify`.
- Aucun emoji dans l'UI ; pictogrammes via `UI_ICONS`/`iconSvgMarkup` de `@epa/core` uniquement.
- Couleurs dans les calques carte WebGL : littéraux hex obligatoires (pas de `var(--…)`) — `EFFORT_LEVELS` de `effort-badge` est déjà en littéraux (`#2e7d46`, `#6f7d1f`, `#b26a00`, `#c24e12`, `#b3261e`).
- Commits en français, suffixés de `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`.

## Structure de fichiers

```
services/api/openapi.yaml                       # + param bbox (T1)
packages/api-client/src/schema.d.ts             # régénéré (T1)
services/api/internal/trails/store_pg.go        # type BBox, ListParams.BBox, branche SQL (T2)
services/api/internal/trails/trails_pg_test.go  # tests intégration store bbox (T2)
services/api/internal/trails/handlers.go        # parse/validation bbox, nextOffset null (T3)
services/api/internal/trails/handlers_test.go   # tests endpoint bbox (T3)
apps/web/src/lib/trails-bbox-layer.ts           # NOUVEAU : couche d'emprise web (T4)
apps/web/src/components/catalogue-map.tsx       # branchement + selectTrail réutilisé (T4)
apps/mobile/src/features/trails/api.ts          # fetchTrailsBBox + useViewportTrails (T5)
apps/mobile/src/components/explore-map.tsx      # source viewport-trails + calque circle (T5)
```

---

### Task 1 : Contrat — `bbox` dans openapi.yaml + client régénéré

**Files:**
- Modify: `services/api/openapi.yaml` (GET /trails, ~ligne 339-410)
- Modify: `packages/api-client/src/schema.d.ts` (régénéré, jamais à la main)

**Interfaces:**
- Produces: paramètre de requête optionnel `bbox?: string` dans les types générés de `GET /trails` — consommé par T4/T5.

- [ ] **Step 1 : ajouter le paramètre au contrat**

Dans `services/api/openapi.yaml`, bloc `parameters` de `GET /trails` (après le paramètre `offset`), ajouter :

```yaml
        - name: bbox
          in: query
          description: >-
            Emprise « minLng,minLat,maxLng,maxLat » (WGS84) : mode carte.
            Réponse plafonnée à 250 sentiers triés par longueur décroissante
            (les grands itinéraires d'abord), nextOffset toujours null,
            limit/offset ignorés. Exclusif avec « near ».
          schema:
            type: string
```

Et compléter la description du `400` de ce même endpoint : ajouter `invalid_bbox — « bbox » mal formé ou combiné avec « near »` à la liste des codes.

- [ ] **Step 2 : régénérer le client**

Run : `pnpm --filter @epa/api-client generate`
Attendu : `packages/api-client/src/schema.d.ts` modifié (le champ `bbox` apparaît dans `git diff`).

- [ ] **Step 3 : vérifier**

Run : `pnpm typecheck`
Attendu : PASS (aucun consommateur n'utilise encore bbox).

- [ ] **Step 4 : commit**

```bash
git add services/api/openapi.yaml packages/api-client/src/schema.d.ts
git commit -m "feat(api): contrat — mode bbox sur GET /trails (carte catalogue)"
```

---

### Task 2 : Store Go — requête par emprise

**Files:**
- Modify: `services/api/internal/trails/store_pg.go`
- Test: `services/api/internal/trails/trails_pg_test.go`

**Interfaces:**
- Produces: `type BBox struct{ MinLng, MinLat, MaxLng, MaxLat float64 }`, champ `BBox *BBox` sur `ListParams`, constante `bboxLimit = 250`. Consommé par T3.
- Consumes: `summaryColumns`, `scanSummary(rows, withDistance bool)`, `blockedAuthorFilter` existants (ne pas les modifier).

- [ ] **Step 1 : écrire le test d'intégration qui échoue**

Dans `trails_pg_test.go` (package trails, réutilise `newTestStore` et ses fixtures : 101 « Balcon de Chamonix » 2 500 m public vers 6.87-6.89/45.92-45.93, 102 « Tour des Fiz » 14 000 m public vers 6.65-6.66/46.05-46.06) :

```go
func TestListBBox(t *testing.T) {
	store, pool := newTestStore(t)
	ctx := context.Background()

	// Une trace privée DANS l'emprise : ne doit jamais sortir en mode bbox.
	if _, err := pool.Exec(ctx, `
		INSERT INTO users (id, email) VALUES
		 ('00000000-0000-0000-0000-000000000002', 'privee@example.fr');
		INSERT INTO trails (owner_id, visibility, slug, name, description,
			geom, geom_simplified, length_m)
		VALUES ('00000000-0000-0000-0000-000000000002', 'private',
			'trace-privee-bbox', 'Trace privée', '',
			ST_GeomFromText('MULTILINESTRING((6.88 45.93,6.89 45.94))', 4326),
			ST_GeomFromText('MULTILINESTRING((6.88 45.93,6.89 45.94))', 4326), 9000)`); err != nil {
		t.Fatalf("fixture privée : %v", err)
	}

	// Emprise couvrant les deux sentiers publics : tri par longueur
	// décroissante (Tour des Fiz 14 km avant Balcon 2,5 km), privé exclu.
	list, err := store.List(ctx, ListParams{
		BBox: &BBox{MinLng: 6.5, MinLat: 45.8, MaxLng: 7.0, MaxLat: 46.2},
	}.normalize())
	if err != nil {
		t.Fatalf("List bbox : %v", err)
	}
	if len(list) != 2 || list[0].Slug != "tour-des-fiz-102" || list[1].Slug != "balcon-de-chamonix-101" {
		t.Fatalf("attendu [tour-des-fiz-102, balcon-de-chamonix-101], reçu %+v", list)
	}

	// Emprise ne couvrant que le Balcon : le Tour des Fiz sort du résultat.
	list, err = store.List(ctx, ListParams{
		BBox: &BBox{MinLng: 6.8, MinLat: 45.9, MaxLng: 6.95, MaxLat: 45.96},
	}.normalize())
	if err != nil {
		t.Fatalf("List bbox restreinte : %v", err)
	}
	if len(list) != 1 || list[0].Slug != "balcon-de-chamonix-101" {
		t.Fatalf("attendu [balcon-de-chamonix-101], reçu %+v", list)
	}

	// Filtre effort combiné : niveau 4 (Tour des Fiz) seul.
	list, err = store.List(ctx, ListParams{
		BBox:    &BBox{MinLng: 6.5, MinLat: 45.8, MaxLng: 7.0, MaxLat: 46.2},
		Efforts: []int{4},
	}.normalize())
	if err != nil {
		t.Fatalf("List bbox+effort : %v", err)
	}
	if len(list) != 1 || list[0].Slug != "tour-des-fiz-102" {
		t.Fatalf("attendu [tour-des-fiz-102], reçu %+v", list)
	}
}
```

- [ ] **Step 2 : vérifier l'échec**

Run : `cd services/api && TEST_DATABASE_URL=postgres://epa:epa@localhost:54322/epa_test go test ./internal/trails/ -run TestListBBox -v`
Attendu : FAIL (`unknown field BBox`)

- [ ] **Step 3 : implémenter**

Dans `store_pg.go` :

1. Ajouter le type et la constante près de `ListParams` (~ligne 107) :

```go
// BBox est une emprise WGS84 pour le mode carte de List.
type BBox struct {
	MinLng, MinLat, MaxLng, MaxLat float64
}

// bboxLimit plafonne le mode carte : assez pour peupler un viewport,
// assez peu pour borner le coût quel que soit le dézoom.
const bboxLimit = 250
```

2. Ajouter le champ à `ListParams` (après `RadiusM`) :

```go
	// BBox : mode carte — remplace near/limit/offset (plafond bboxLimit,
	// tri par longueur décroissante, pas de pagination).
	BBox *BBox
```

3. Dans `List`, insérer une branche AVANT le `if p.Near != nil` (le bbox
   est exclusif avec near, garanti par le handler) :

```go
	if p.BBox != nil {
		b := p.BBox
		rows, err = s.pool.Query(ctx, `
			SELECT `+summaryColumns+`
			FROM trails t
			WHERE t.visibility = 'public' AND t.deleted_at IS NULL
			  AND ($1 = '' OR t.name ILIKE '%' || $1 || '%')
			  AND (COALESCE(cardinality($2::int[]), 0) = 0 OR t.effort_level = ANY($2::int[]))
			  AND ST_Intersects(t.geom_simplified, ST_MakeEnvelope($3, $4, $5, $6, 4326))
			  `+fmt.Sprintf(blockedAuthorFilter, 7)+`
			ORDER BY t.length_m DESC, t.id
			LIMIT `+strconv.Itoa(bboxLimit),
			p.Q, p.Efforts, b.MinLng, b.MinLat, b.MaxLng, b.MaxLat, p.ViewerID)
	} else if p.Near != nil {
```

(la fin du `if/else` existant est inchangée ; le scan existant convient :
`scanSummary(rows, p.Near != nil)` vaut `false` en mode bbox, mêmes
colonnes que la branche sans near). Vérifier que `strconv` est importé.

- [ ] **Step 4 : vérifier le succès**

Run : `cd services/api && TEST_DATABASE_URL=postgres://epa:epa@localhost:54322/epa_test go test ./internal/trails/ -run TestListBBox -v`
Attendu : PASS
Run aussi : `cd services/api && go vet ./... && go test ./internal/trails/` (sans DB : skip propre)

- [ ] **Step 5 : commit**

```bash
git add services/api/internal/trails/store_pg.go services/api/internal/trails/trails_pg_test.go
git commit -m "feat(api): store — mode bbox de List (ST_Intersects, tri longueur, plafond 250)"
```

---

### Task 3 : Handler Go — parse, validation, nextOffset

**Files:**
- Modify: `services/api/internal/trails/handlers.go` (fonction `list`, ~lignes 56-140)
- Test: `services/api/internal/trails/handlers_test.go`

**Interfaces:**
- Consumes: `BBox`, `ListParams.BBox` (T2), helpers de test `newTestRouter`/`get` existants.

- [ ] **Step 1 : écrire les tests qui échouent**

Dans `handlers_test.go` :

```go
func TestListTrailsBBox(t *testing.T) {
	h, _ := newTestRouter(t)

	// Mode carte : tri par longueur décroissante, nextOffset toujours null.
	rec, body := get(t, h, "/v1/trails?bbox=6.5,45.8,7.0,46.2", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d : %s", rec.Code, body)
	}
	var out struct {
		Trails     []Summary `json:"trails"`
		NextOffset *int      `json:"nextOffset"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		t.Fatalf("JSON : %v", err)
	}
	if len(out.Trails) != 2 || out.Trails[0].Slug != "tour-des-fiz-102" {
		t.Fatalf("attendu Tour des Fiz d'abord (plus long), reçu %+v", out.Trails)
	}
	if out.NextOffset != nil {
		t.Fatalf("nextOffset = %v, attendu null en mode bbox", *out.NextOffset)
	}
}

func TestListTrailsBBoxInvalide(t *testing.T) {
	h, _ := newTestRouter(t)
	for _, path := range []string{
		"/v1/trails?bbox=6.5,45.8,7.0",             // 3 valeurs
		"/v1/trails?bbox=abc,45.8,7.0,46.2",        // non numérique
		"/v1/trails?bbox=7.0,45.8,6.5,46.2",        // ouest >= est
		"/v1/trails?bbox=6.5,46.2,7.0,45.8",        // sud >= nord
		"/v1/trails?bbox=-190,45.8,7.0,46.2",       // hors bornes WGS84
		"/v1/trails?bbox=6.5,45.8,7.0,46.2&near=45.9,6.8", // exclusif avec near
	} {
		rec, body := get(t, h, path, "")
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("%s : code = %d, attendu 400 : %s", path, rec.Code, body)
		}
		var e struct {
			Code string `json:"code"`
		}
		if err := json.Unmarshal(body, &e); err != nil || e.Code != "invalid_bbox" {
			t.Fatalf("%s : code erreur = %q, attendu invalid_bbox", path, e.Code)
		}
	}
}
```

- [ ] **Step 2 : vérifier l'échec**

Run : `cd services/api && TEST_DATABASE_URL=postgres://epa:epa@localhost:54322/epa_test go test ./internal/trails/ -run 'TestListTrailsBBox' -v`
Attendu : FAIL (200 avec tri par proximité / pas de 400 invalid_bbox)

- [ ] **Step 3 : implémenter**

Dans `handlers.go`, fonction `list`, insérer APRÈS le bloc de parse de
`near` (donc `near` est déjà connu) :

```go
	// Mode carte : emprise « minLng,minLat,maxLng,maxLat », exclusif avec
	// near (deux logiques de tri incompatibles), pagination ignorée.
	var bbox *BBox
	if raw := q.Get("bbox"); raw != "" {
		if near != nil {
			writeError(w, http.StatusBadRequest, "invalid_bbox", "bbox et near sont exclusifs")
			return
		}
		parts := strings.Split(raw, ",")
		if len(parts) != 4 {
			writeError(w, http.StatusBadRequest, "invalid_bbox", "bbox attend « minLng,minLat,maxLng,maxLat »")
			return
		}
		vals := make([]float64, 4)
		for i, part := range parts {
			v, err := strconv.ParseFloat(strings.TrimSpace(part), 64)
			if err != nil {
				writeError(w, http.StatusBadRequest, "invalid_bbox", "bbox attend « minLng,minLat,maxLng,maxLat »")
				return
			}
			vals[i] = v
		}
		b := BBox{MinLng: vals[0], MinLat: vals[1], MaxLng: vals[2], MaxLat: vals[3]}
		if b.MinLng < -180 || b.MaxLng > 180 || b.MinLat < -90 || b.MaxLat > 90 ||
			b.MinLng >= b.MaxLng || b.MinLat >= b.MaxLat {
			writeError(w, http.StatusBadRequest, "invalid_bbox", "bbox attend « minLng,minLat,maxLng,maxLat »")
			return
		}
		bbox = &b
	}
```

Puis compléter la construction des params :

```go
	params := ListParams{Near: near, RadiusM: radius, Q: q.Get("q"), BBox: bbox,
		Efforts: efforts, Limit: limit, Offset: offset, ViewerID: viewerID}.normalize()
```

Et conditionner le nextOffset (mode bbox : jamais de suite) :

```go
	var next *int
	if params.BBox == nil && len(list) == params.Limit {
		v := params.Offset + len(list)
		next = &v
	}
```

- [ ] **Step 4 : vérifier le succès**

Run : `cd services/api && TEST_DATABASE_URL=postgres://epa:epa@localhost:54322/epa_test go test -p 1 ./internal/trails/`
Attendu : PASS (toute la suite du package, pas seulement les nouveaux)

- [ ] **Step 5 : commit**

```bash
git add services/api/internal/trails/handlers.go services/api/internal/trails/handlers_test.go
git commit -m "feat(api): GET /trails?bbox — validation, exclusivité near, nextOffset null"
```

---

### Task 4 : Web — couche d'emprise sur la carte de /sentiers

**Files:**
- Create: `apps/web/src/lib/trails-bbox-layer.ts`
- Modify: `apps/web/src/components/catalogue-map.tsx`

**Interfaces:**
- Consumes: contrat `bbox` (T1 — mais le fetch est un `fetch` brut comme dans `zones-layer.ts`, pas le client généré), `EFFORT_LEVELS` (`@/components/effort-badge`), pattern `zones-layer.ts` (IControl, debounce 400 ms).
- Produces: `class TrailsBBoxLayer implements maplibregl.IControl` avec constructeur `new TrailsBBoxLayer({ excludeIds, onPick })` où `onPick(t: BBoxTrail)` reçoit un sentier de la couche ; `interface BBoxTrail { id: string; slug: string; name: string; lengthM: number; ascentM?: number; effortLevel?: number; startLat?: number; startLng?: number }`.

- [ ] **Step 1 : créer `apps/web/src/lib/trails-bbox-layer.ts`**

```ts
import type * as GeoJSON from "geojson";
import maplibregl from "maplibre-gl";

import { EFFORT_LEVELS } from "@/components/effort-badge";

/**
 * Couche « sentiers de la vue » : à chaque déplacement de carte (débouncé),
 * une requête GET /trails?bbox=<vue> remplace la source — jusqu'à 250
 * sentiers triés par longueur décroissante (les GR émergent au dézoom).
 * Rendu en points `circle` (couleur = effort) sous les marqueurs-pilules de
 * la page courante ; les sentiers déjà en pilule sont exclus (dédup par id).
 * Pas de tuiles ni de cache : les réponses sont légères, la simplicité prime.
 */

const API_URL =
  process.env.NEXT_PUBLIC_EPA_API_URL ?? "http://localhost:8781/v1";

const SOURCE_ID = "epa-bbox-trails";
const LAYER_ID = "epa-bbox-trails-dots";
/** Halo blanc sous le point : lisible sur fond IGN chargé comme sur libre. */
const HALO_LAYER_ID = "epa-bbox-trails-halo";
const DEBOUNCE_MS = 400;

export interface BBoxTrail {
  id: string;
  slug: string;
  name: string;
  lengthM: number;
  ascentM?: number;
  effortLevel?: number;
  startLat?: number;
  startLng?: number;
}

/** Couleur par effort — littéraux WebGL, mêmes teintes que les pilules. */
const effortColorExpression: maplibregl.ExpressionSpecification = [
  "match",
  ["get", "effortLevel"],
  1, EFFORT_LEVELS[1]!.bg,
  2, EFFORT_LEVELS[2]!.bg,
  3, EFFORT_LEVELS[3]!.bg,
  4, EFFORT_LEVELS[4]!.bg,
  5, EFFORT_LEVELS[5]!.bg,
  EFFORT_LEVELS[3]!.bg,
];

export class TrailsBBoxLayer implements maplibregl.IControl {
  private map?: maplibregl.Map;
  private excludeIds: Set<string>;
  private onPick: (trail: BBoxTrail) => void;
  private trails = new Map<string, BBoxTrail>();
  private abort?: AbortController;
  private moveTimer?: ReturnType<typeof setTimeout>;
  private onStyleLoad?: () => void;
  private onMoveEnd?: () => void;

  constructor(options: { excludeIds: Set<string>; onPick: (trail: BBoxTrail) => void }) {
    this.excludeIds = options.excludeIds;
    this.onPick = options.onPick;
  }

  onAdd(map: maplibregl.Map): HTMLElement {
    this.map = map;

    this.onStyleLoad = () => {
      this.createLayers();
      this.syncSource();
    };
    map.on("style.load", this.onStyleLoad);

    map.on("click", LAYER_ID, (e) => {
      const props = e.features?.[0]?.properties as BBoxTrail | undefined;
      if (props?.slug) this.onPick(props);
    });
    map.on("mouseenter", LAYER_ID, () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", LAYER_ID, () => {
      map.getCanvas().style.cursor = "";
    });

    this.onMoveEnd = () => {
      clearTimeout(this.moveTimer);
      this.moveTimer = setTimeout(() => void this.loadViewport(), DEBOUNCE_MS);
    };
    map.on("moveend", this.onMoveEnd);
    void this.loadViewport();

    // Contrôle sans UI : conteneur vide requis par l'interface IControl.
    const container = document.createElement("div");
    container.className = "maplibregl-ctrl";
    return container;
  }

  onRemove(): void {
    clearTimeout(this.moveTimer);
    this.abort?.abort();
    if (this.map && this.onStyleLoad) this.map.off("style.load", this.onStyleLoad);
    if (this.map && this.onMoveEnd) this.map.off("moveend", this.onMoveEnd);
    this.map = undefined;
  }

  private createLayers(): void {
    const map = this.map;
    if (!map || map.getSource(SOURCE_ID)) return;
    map.addSource(SOURCE_ID, {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
    map.addLayer({
      id: HALO_LAYER_ID,
      type: "circle",
      source: SOURCE_ID,
      /* fixe : halo blanc, détache le point du fond quel que soit le thème */
      paint: { "circle-radius": 7, "circle-color": "#ffffff", "circle-opacity": 0.9 },
    });
    map.addLayer({
      id: LAYER_ID,
      type: "circle",
      source: SOURCE_ID,
      paint: { "circle-radius": 5, "circle-color": effortColorExpression },
    });
  }

  private syncSource(): void {
    const map = this.map;
    if (!map) return;
    const source = map.getSource(SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    const features: GeoJSON.Feature[] = [];
    for (const trail of this.trails.values()) {
      if (this.excludeIds.has(trail.id)) continue;
      if (trail.startLat == null || trail.startLng == null) continue;
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [trail.startLng, trail.startLat] },
        properties: trail as unknown as GeoJSON.GeoJsonProperties,
      });
    }
    source?.setData({ type: "FeatureCollection", features });
  }

  private async loadViewport(): Promise<void> {
    const map = this.map;
    if (!map) return;
    const b = map.getBounds();
    const bbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]
      .map((v) => v.toFixed(4))
      .join(",");
    this.abort?.abort();
    const abort = new AbortController();
    this.abort = abort;
    try {
      const res = await fetch(`${API_URL}/trails?bbox=${bbox}`, { signal: abort.signal });
      if (!res.ok) return;
      const data = (await res.json()) as { trails?: BBoxTrail[] };
      this.trails = new Map((data.trails ?? []).map((t) => [t.id, t]));
      this.syncSource();
    } catch {
      // Requête annulée ou réseau indisponible : la vue suivante réessaiera.
    }
  }
}
```

Note : les longitudes d'un dézoom mondial peuvent dépasser ±180 (copies du
monde) — l'API répondrait 400. Clamper avant l'envoi :

```ts
    const bbox = [
      Math.max(-180, b.getWest()),
      Math.max(-90, b.getSouth()),
      Math.min(180, b.getEast()),
      Math.min(90, b.getNorth()),
    ]
      .map((v) => v.toFixed(4))
      .join(",");
```
(utiliser cette version clampée, pas la naïve.)

- [ ] **Step 2 : brancher dans `catalogue-map.tsx`**

1. Importer : `import { TrailsBBoxLayer, type BBoxTrail } from "@/lib/trails-bbox-layer";`
2. Dans `createMap`, après `map.addControl(new ZonesToggle());` :

```ts
  // Couche « sentiers de la vue » : peuple la carte au fil des déplacements,
  // sous les pilules de la page courante (dédup par id).
  map.addControl(
    new TrailsBBoxLayer({
      excludeIds: new Set(withStart.map((t) => t.id)),
      onPick: (t) => {
        void selectTrail(map, popup, t as MapTrail);
      },
    }),
  );
```

3. `selectTrail` est déjà compatible (`MapTrail` et `BBoxTrail` partagent
   slug/name/lengthM/ascentM/effortLevel/startLat/startLng) — ne pas le
   dupliquer. Déclarer `popup` AVANT l'appel à `addControl` (déplacer la
   ligne `const popup = …` au-dessus si nécessaire).

- [ ] **Step 3 : vérifier**

Run : `pnpm typecheck`
Attendu : PASS

- [ ] **Step 4 : commit**

```bash
git add apps/web/src/lib/trails-bbox-layer.ts apps/web/src/components/catalogue-map.tsx
git commit -m "feat(web): la carte du catalogue charge les sentiers de la vue (bbox)"
```

---

### Task 5 : Mobile — couche d'emprise sur l'onglet Explorer

**Files:**
- Modify: `apps/mobile/src/features/trails/api.ts`
- Modify: `apps/mobile/src/components/explore-map.tsx`

**Interfaces:**
- Consumes: `api` (`@/features/auth/session`), `TrailSummary` existant, `ZoneBounds` (`@/features/zones/api` : `{ west, south, east, north }`), `EFFORT_LEVELS` mobile, `maplibre.GeoJSONSource`/`Layer`.
- Produces: `function useViewportTrails(bounds: ZoneBounds): TrailSummary[]` dans `features/trails/api.ts`.

- [ ] **Step 1 : ajouter le fetch et le hook dans `features/trails/api.ts`**

Après `fetchTrails` :

```ts
function fetchTrailsBBox(bounds: { west: number; south: number; east: number; north: number }) {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const bbox = [
    clamp(bounds.west, -180, 180),
    clamp(bounds.south, -90, 90),
    clamp(bounds.east, -180, 180),
    clamp(bounds.north, -90, 90),
  ]
    .map((v) => v.toFixed(4))
    .join(',');
  return api.GET('/trails', { params: { query: { bbox } } });
}
```

Puis le hook (imports à compléter : `useEffect`, `useRef`, `useState` de react) :

```ts
/**
 * Sentiers de l'emprise courante pour la couche carte (jusqu'à 250, triés
 * par longueur décroissante côté serveur). Débouncé : l'emprise change à
 * chaque fin de déplacement. Confort en ligne uniquement — pas de cache
 * hors-ligne, un échec réseau laisse la couche telle quelle.
 */
export function useViewportTrails(bounds: {
  west: number;
  south: number;
  east: number;
  north: number;
}): TrailSummary[] {
  const [trails, setTrails] = useState<TrailSummary[]>([]);
  const generation = useRef(0);
  useEffect(() => {
    const id = ++generation.current;
    const timer = setTimeout(() => {
      void fetchTrailsBBox(bounds).then((res) => {
        // Réponse obsolète (l'emprise a déjà changé) : ignorée.
        if (id !== generation.current || !res.data) return;
        setTrails(res.data.trails);
      });
    }, 400);
    return () => clearTimeout(timer);
  }, [bounds]);
  return trails;
}
```

- [ ] **Step 2 : brancher dans `explore-map.tsx`**

1. Imports : `useViewportTrails` depuis `@/features/trails/api`.
2. Dans le composant, après le `useState` de `regionBounds` (l'emprise est
   déjà suivie pour la couche zones — la réutiliser telle quelle) :

```ts
  // Sentiers de l'emprise (couche points) : suit la carte, dédup avec les
  // pilules de la recherche courante.
  const viewportTrails = useViewportTrails(regionBounds);
  const pillIds = useMemo(() => new Set(markers.map((m) => m.id)), [markers]);
  const viewportFeatures = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: viewportTrails
        .filter(
          (t) => !pillIds.has(t.id) && t.startLat != null && t.startLng != null,
        )
        .map((t) => ({
          type: 'Feature' as const,
          properties: { id: t.id, effortLevel: t.effortLevel ?? 3 },
          geometry: {
            type: 'Point' as const,
            coordinates: [t.startLng!, t.startLat!],
          },
        })),
    }),
    [viewportTrails, pillIds],
  );
```

3. Dans le JSX, APRÈS `<ZonesLayer …/>` et AVANT le bloc `selectedLine`
   (sous le tracé sélectionné et sous les pilules — les `Marker` RN sont
   toujours au-dessus des calques) :

```tsx
        {/* Sentiers de l'emprise : points colorés par effort, sous les
            pilules. Tap → sélection comme une pilule. */}
        <GeoJSONSource
          id="viewport-trails"
          data={viewportFeatures}
          onPress={(e) => {
            const id = e.features?.[0]?.properties?.id as string | undefined;
            const trail = viewportTrails.find((t) => t.id === id);
            if (trail) onSelect(trail);
          }}>
          {/* fixe : halo blanc + point couleur d'effort (rendu carto, hors thème) */}
          <Layer
            id="viewport-trails-halo"
            type="circle"
            paint={{ 'circle-radius': 7, 'circle-color': '#ffffff', 'circle-opacity': 0.9 }}
          />
          <Layer
            id="viewport-trails-dots"
            type="circle"
            paint={{
              'circle-radius': 5,
              'circle-color': [
                'match',
                ['get', 'effortLevel'],
                1, EFFORT_LEVELS[1]!.bg,
                2, EFFORT_LEVELS[2]!.bg,
                3, EFFORT_LEVELS[3]!.bg,
                4, EFFORT_LEVELS[4]!.bg,
                5, EFFORT_LEVELS[5]!.bg,
                EFFORT_LEVELS[3]!.bg,
              ],
            }}
          />
        </GeoJSONSource>
```

Note : si la prop de tap de `GeoJSONSource` du wrapper MapLibre RN n'est
pas `onPress` (vérifier dans `zones-layer.tsx` mobile ou les types du
paquet — certains wrappers exposent `onPress` sur la source, d'autres
exigent une `CircleLayer` interrogée via `queryRenderedFeatures`),
reprendre le mécanisme exact utilisé par `ZonesLayer` pour ses taps de
polygones (même paquet, même pattern).

- [ ] **Step 3 : vérifier**

Run : `pnpm typecheck`
Attendu : PASS

- [ ] **Step 4 : commit**

```bash
git add apps/mobile/src/features/trails/api.ts apps/mobile/src/components/explore-map.tsx
git commit -m "feat(mobile): l'onglet Explorer montre les sentiers de l'emprise (bbox)"
```

---

### Task 6 : Vérification en conditions réelles

Pas de TDD : validation de bout en bout (skill superpowers:verification-before-completion).

- [ ] **Step 1 : API locale**

```bash
make db-up && make api   # (en tâche de fond ; EPA_ENV=dev PORT=8781 si lancé à la main)
curl -s "localhost:8781/v1/trails?bbox=6.5,45.8,7.0,46.2" | python3 -m json.tool | head -30
curl -s -o /dev/null -w "%{http_code}\n" "localhost:8781/v1/trails?bbox=bad"          # 400
curl -s -o /dev/null -w "%{http_code}\n" "localhost:8781/v1/trails?bbox=6.5,45.8,7.0,46.2&near=45.9,6.8"  # 400
```
Attendu : 200 avec sentiers triés par longueur, deux 400 `invalid_bbox`.
(La DB locale contient les 537 sentiers des Vosges : `bbox=6.5,47.7,7.5,48.7` doit renvoyer 250 sentiers.)

- [ ] **Step 2 : web (skill scoped `apps/web:verify`)**

Dézoomer la carte de `/sentiers` au niveau France : des points colorés
apparaissent sur les massifs couverts en base locale (Vosges + Chamonix),
les plus longs d'abord. Cliquer un point : infobulle + tracé, lien fiche.
Vérifier que les pilules de la liste restent au-dessus des points.

- [ ] **Step 3 : mobile (skill scoped `apps/mobile:verify`)**

Simulateur iOS + dev build : dézoomer l'onglet Explorer au niveau France →
points sur les massifs ; tap sur un point → sélection du sentier (fiche
aperçu). Si l'environnement Maestro n'est pas disponible dans la session,
le signaler explicitement et reporter cette vérification à l'utilisateur.

- [ ] **Step 4 : CI locale complète**

```bash
pnpm typecheck && pnpm test
cd services/api && go vet ./... && TEST_DATABASE_URL=postgres://epa:epa@localhost:54322/epa_test go test -p 1 ./...
git diff --exit-code packages/api-client/src/schema.d.ts  # fraîcheur du client généré
```
Attendu : tout vert.

---

## Self-review (fait à la rédaction)

- **Couverture spec** : param bbox + plafond 250 + tri longueur + nextOffset null + exclusivité near + validation (T1-T3) ; couche web refetch-replace débouncée, circle sous pilules, dédup, clic → selectTrail, AbortController (T4) ; hook mobile + ShapeSource/circle + dédup + tap → onSelect, liste near inchangée (T5) ; vérification réelle web+mobile (T6). Exclusions (pas de tuiles/cache/clustering) respectées.
- **Placeholders** : aucun ; la seule incertitude assumée (prop de tap du wrapper MapLibre RN) est bornée avec sa méthode de résolution (copier ZonesLayer mobile).
- **Cohérence des types** : `BBox{MinLng,MinLat,MaxLng,MaxLat}` identique T2/T3 ; `BBoxTrail` structurellement compatible `MapTrail` (T4) ; `useViewportTrails(bounds)` consomme le `regionBounds: ZoneBounds` existant (T5) ; ordre des paramètres bbox « minLng,minLat,maxLng,maxLat » identique partout (openapi, handler, fronts).
