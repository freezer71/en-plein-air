# Import du catalogue France — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** Remplacer le seed pilote Chamonix par `cmd/import-trails`, qui importe des milliers de sentiers OSM réels (3–80 km) sur les six grands massifs français, avec altimétrie IGN, barre de qualité, caches disque avec reprise, et purge soft-delete des sentiers catalogue disparus.

**Architecture :** Nouveau package `services/api/internal/importer` (tuiles, filtres, clients Overpass/IGN, cache, store, orchestrateur) + binaire `cmd/import-trails` mince. Réutilise `internal/seed` (stitching, resample, D+/D-, durée DIN, effort, spots) et `internal/trails` (ComputeBivouacSpots, ComputeTrailPois, WaterwayFetcher, PgStore) sans les modifier. Aucun changement de schéma DB ni d'`openapi.yaml`.

**Tech stack :** Go 1.26, pgx v5, PostGIS, Overpass API, altimétrie IGN Géoplateforme (`data.geopf.fr`), WFS BD TOPO (existant).

**Spec :** `docs/superpowers/specs/2026-08-05-import-catalogue-france-design.md`

## Global Constraints

- Tout en français : commentaires, logs, messages d'erreur, doc.
- Fichiers Go en kebab-case ? Non — conventions Go standard (`snake_case.go` comme l'existant : `waterways_cache.go`).
- Aucune modification d'`openapi.yaml`, de `packages/api-client`, ni des migrations : le schéma DB actuel suffit.
- Tests unitaires : `cd services/api && go test ./internal/importer/`. Intégration : préfixer `TEST_DATABASE_URL=postgres://epa:epa@localhost:54322/epa_test` (nécessite `make db-up`).
- Politesse API : User-Agent identifiable sur Overpass, pauses configurables (`Sleep`) — 0 dans les tests.
- `internal/seed` et `internal/trails` ne sont pas modifiés (sauf mention explicite : aucune).
- Chaque tâche se termine par un commit dont le message suit le style du repo (français, préfixes `feat:`/`docs:`/`chore:` facultatifs — voir `git log`).

## Structure de fichiers

```
services/api/internal/importer/
  massifs.go            # BBox, Massif, Massifs, ParseMassifs, AlignedTiles
  massifs_test.go
  filters.go            # IsHumanName, CleanRef, PlausibleAscent, Slugify, bornes
  filters_test.go
  cache.go              # Cache disque JSON (Get/Put atomique)
  cache_test.go
  elevation.go          # IGNElevation (lots de 150 pts, retry) + sleepCtx
  elevation_test.go
  overpass.go           # OverpassTiles (relations hiking par tuile, cache, miroirs)
  overpass_test.go
  waterways_cache.go    # CachedWaterways (décorateur trails.WaterwayFetcher)
  waterways_cache_test.go
  store.go              # Store pgx : UpsertTrail, PurgeMissing
  store_pg_test.go      # intégration (gated TEST_DATABASE_URL)
  run.go                # Config, Stats, Run, importOne, relationHash, buildProfile
  run_test.go
services/api/cmd/import-trails/main.go   # flags + câblage
services/api/cmd/seed/                   # SUPPRIMÉ
```

---

### Task 1 : Massifs, bboxes et tuiles alignées

**Files:**
- Create: `services/api/internal/importer/massifs.go`
- Test: `services/api/internal/importer/massifs_test.go`

**Interfaces:**
- Produces: `type BBox struct{ MinLat, MinLng, MaxLat, MaxLng float64 }`, `type Massif struct{ Key, Name string; Box BBox }`, `var Massifs []Massif`, `func ParseMassifs(csv string) ([]Massif, error)`, `func AlignedTiles(b BBox, step float64) []BBox`

- [ ] **Step 1 : écrire les tests qui échouent**

```go
package importer

import "testing"

func TestAlignedTilesCouvreLaBBox(t *testing.T) {
	// Tuiles alignées sur la grille 0,5° : une bbox 45.1..45.9 / 5.1..5.9
	// est couverte par 4 tuiles partant de 45.0/5.0.
	tiles := AlignedTiles(BBox{MinLat: 45.1, MinLng: 5.1, MaxLat: 45.9, MaxLng: 5.9}, 0.5)
	if len(tiles) != 4 {
		t.Fatalf("len = %d, attendu 4 : %v", len(tiles), tiles)
	}
	if tiles[0].MinLat != 45.0 || tiles[0].MinLng != 5.0 {
		t.Fatalf("première tuile = %+v, attendu coin 45.0/5.0", tiles[0])
	}
}

func TestAlignedTilesLongitudesNegatives(t *testing.T) {
	// Pyrénées : lng négatives, l'alignement doit arrondir vers le bas (-2.0).
	tiles := AlignedTiles(BBox{MinLat: 42.2, MinLng: -1.9, MaxLat: 42.4, MaxLng: -1.6}, 0.5)
	if len(tiles) != 1 {
		t.Fatalf("len = %d, attendu 1 : %v", len(tiles), tiles)
	}
	if tiles[0].MinLng != -2.0 {
		t.Fatalf("MinLng = %v, attendu -2.0", tiles[0].MinLng)
	}
}

func TestParseMassifs(t *testing.T) {
	all, err := ParseMassifs("")
	if err != nil || len(all) != 6 {
		t.Fatalf("défaut = %d massifs (err %v), attendu 6", len(all), err)
	}
	two, err := ParseMassifs("vosges, jura")
	if err != nil || len(two) != 2 || two[0].Key != "vosges" {
		t.Fatalf("vosges,jura = %v (err %v)", two, err)
	}
	if _, err := ParseMassifs("atlantide"); err == nil {
		t.Fatal("massif inconnu : erreur attendue")
	}
}
```

- [ ] **Step 2 : vérifier l'échec**

Run : `cd services/api && go test ./internal/importer/`
Attendu : FAIL (package inexistant / `undefined: AlignedTiles`)

- [ ] **Step 3 : implémenter**

```go
// Package importer : pipeline d'import du catalogue France depuis OSM.
// Découpe les grands massifs en tuiles Overpass, filtre les relations,
// enrichit (altimétrie IGN, bivouacs, POI) et écrit dans le catalogue.
package importer

import (
	"fmt"
	"math"
	"strings"
)

// BBox est une emprise géographique (degrés WGS84).
type BBox struct {
	MinLat, MinLng, MaxLat, MaxLng float64
}

// Massif est une zone d'import déclarée en dur — extensible en ajoutant
// une entrée (les recouvrements entre massifs sont dédoublonnés par id
// de relation au moment de l'import).
type Massif struct {
	Key  string // identifiant CLI (kebab-case)
	Name string
	Box  BBox
}

// Massifs : les six grands massifs de la V1. Emprises volontairement
// larges (les tuiles vides coûtent une requête Overpass quasi gratuite).
var Massifs = []Massif{
	{Key: "alpes", Name: "Alpes", Box: BBox{43.7, 5.0, 46.5, 7.75}},
	{Key: "pyrenees", Name: "Pyrénées", Box: BBox{42.2, -1.9, 43.4, 3.25}},
	{Key: "corse", Name: "Corse", Box: BBox{41.3, 8.5, 43.05, 9.6}},
	{Key: "massif-central", Name: "Massif central", Box: BBox{43.9, 1.7, 46.0, 4.6}},
	{Key: "vosges", Name: "Vosges", Box: BBox{47.7, 6.5, 48.7, 7.5}},
	{Key: "jura", Name: "Jura", Box: BBox{45.8, 5.3, 47.5, 7.05}},
}

// ParseMassifs résout une liste CSV de clés ("alpes,jura") ; vide = tous.
func ParseMassifs(csv string) ([]Massif, error) {
	if strings.TrimSpace(csv) == "" {
		return Massifs, nil
	}
	valides := make([]string, len(Massifs))
	for i, m := range Massifs {
		valides[i] = m.Key
	}
	var out []Massif
	for _, k := range strings.Split(csv, ",") {
		k = strings.TrimSpace(k)
		found := false
		for _, m := range Massifs {
			if m.Key == k {
				out = append(out, m)
				found = true
				break
			}
		}
		if !found {
			return nil, fmt.Errorf("massif inconnu %q (valides : %s)", k, strings.Join(valides, ", "))
		}
	}
	return out, nil
}

// AlignedTiles couvre b de tuiles carrées de step degrés, alignées sur la
// grille mondiale (coins multiples de step) : deux emprises voisines
// partagent ainsi leurs tuiles, donc leurs entrées de cache.
func AlignedTiles(b BBox, step float64) []BBox {
	var tiles []BBox
	for lat := math.Floor(b.MinLat/step) * step; lat < b.MaxLat; lat += step {
		for lng := math.Floor(b.MinLng/step) * step; lng < b.MaxLng; lng += step {
			tiles = append(tiles, BBox{lat, lng, lat + step, lng + step})
		}
	}
	return tiles
}
```

- [ ] **Step 4 : vérifier le succès**

Run : `cd services/api && go test ./internal/importer/`
Attendu : PASS

- [ ] **Step 5 : commit**

```bash
git add services/api/internal/importer/massifs.go services/api/internal/importer/massifs_test.go
git commit -m "feat(api): package importer — massifs et tuiles alignées"
```

---

### Task 2 : Filtres qualité (nom, ref, vraisemblance, slug)

**Files:**
- Create: `services/api/internal/importer/filters.go`
- Test: `services/api/internal/importer/filters_test.go`

**Interfaces:**
- Produces: `const MinLengthM = 3_000`, `const MaxLengthM = 80_000`, `const MaxAscentMPerKm = 250.0`, `func IsHumanName(name string) bool`, `func CleanRef(ref string) string`, `func PlausibleAscent(lengthM, ascentM float64) bool`, `func Slugify(name string, id int64) string`

- [ ] **Step 1 : écrire les tests qui échouent**

```go
package importer

import "testing"

func TestIsHumanName(t *testing.T) {
	oui := []string{"Col de Tricot", "GR 20", "Tour des Fiz", "Sentier des Gardes"}
	non := []string{
		"", "ab", "12345",
		"r450-le-hohneck-1363m-et-six-lacs-vosgiens", // nom-slug d'un export
		"tour-des-fiz-variante-nord",                 // idem
	}
	for _, n := range oui {
		if !IsHumanName(n) {
			t.Errorf("IsHumanName(%q) = false, attendu true", n)
		}
	}
	for _, n := range non {
		if IsHumanName(n) {
			t.Errorf("IsHumanName(%q) = true, attendu false", n)
		}
	}
}

func TestCleanRef(t *testing.T) {
	cases := map[string]string{
		"GR 20": "GR 20", "GR5": "GR5", "GRP": "GRP", "HRP": "HRP",
		"TMB": "TMB", "GTJ": "GTJ", "PR6": "PR6", "GR 654": "GR 654",
		// Refs techniques de réseau local : masquées.
		"RW10": "", "RW 7": "", "T12": "", "E5": "", "": "",
		"Sentier balcon sud": "",
	}
	for in, want := range cases {
		if got := CleanRef(in); got != want {
			t.Errorf("CleanRef(%q) = %q, attendu %q", in, got, want)
		}
	}
}

func TestPlausibleAscent(t *testing.T) {
	if !PlausibleAscent(10_000, 1_500) { // 150 m/km : raide mais réel
		t.Error("10 km / +1500 m devrait être vraisemblable")
	}
	if PlausibleAscent(5_000, 2_000) { // 400 m/km : artefact
		t.Error("5 km / +2000 m devrait être rejeté")
	}
	if PlausibleAscent(0, 100) {
		t.Error("longueur nulle : rejet attendu")
	}
}

func TestSlugify(t *testing.T) {
	if got := Slugify("Col de Balme — l'Aiguillette", 42); got != "col-de-balme-l-aiguillette-42" {
		t.Errorf("Slugify = %q", got)
	}
}
```

- [ ] **Step 2 : vérifier l'échec**

Run : `cd services/api && go test ./internal/importer/ -run 'TestIsHumanName|TestCleanRef|TestPlausibleAscent|TestSlugify'`
Attendu : FAIL (`undefined: IsHumanName` …)

- [ ] **Step 3 : implémenter**

`Slugify` est repris tel quel de `cmd/seed/main.go:248-260` (exporté ; il sera supprimé de là avec `cmd/seed` en Task 9).

```go
package importer

import (
	"fmt"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

// Bornes du catalogue : randos à la journée et étapes/sections de GR.
const (
	MinLengthM = 3_000
	MaxLengthM = 80_000
	// Au-delà de 250 m de D+ par km en moyenne : donnée corrompue
	// (bruit GPS, tracé aberrant), pas un sentier praticable.
	MaxAscentMPerKm = 250.0
)

// slugLikeRe : trois segments minuscules ou plus séparés par des tirets —
// un identifiant d'export, pas un nom («r450-le-hohneck-1363m-…»).
var slugLikeRe = regexp.MustCompile(`^[a-z0-9]+(?:[-_][a-z0-9]+){2,}$`)

// IsHumanName écarte les noms qui ne sont pas présentables dans l'UI.
func IsHumanName(name string) bool {
	name = strings.TrimSpace(name)
	if utf8.RuneCountInString(name) < 3 {
		return false
	}
	hasLetter := false
	for _, r := range name {
		if unicode.IsLetter(r) {
			hasLetter = true
			break
		}
	}
	return hasLetter && !slugLikeRe.MatchString(name)
}

// refRe : seuls les codes d'itinéraires connus des randonneurs sont
// affichables (GR 20, GRP, HRP, TMB, GTJ…). Les refs techniques de réseau
// («RW10», «T12», «E5») n'apportent rien en UI.
var refRe = regexp.MustCompile(`^(?i:GR|GRP|PR|HRP|TMB|GT[A-Za-z]{0,3})[ -]?\d{0,3}[A-Za-z]?$`)

// CleanRef renvoie la ref si elle est affichable, sinon "".
func CleanRef(ref string) string {
	ref = strings.TrimSpace(ref)
	if refRe.MatchString(ref) {
		return ref
	}
	return ""
}

// PlausibleAscent borne le dénivelé moyen — garde-fou contre les données
// corrompues, pas une cotation.
func PlausibleAscent(lengthM, ascentM float64) bool {
	if lengthM <= 0 {
		return false
	}
	return ascentM/(lengthM/1000) <= MaxAscentMPerKm
}

var slugRe = regexp.MustCompile(`[^a-z0-9]+`)

// Slugify dérive un slug unique du nom et de l'id de relation OSM.
func Slugify(name string, id int64) string {
	s := strings.ToLower(name)
	replacer := strings.NewReplacer(
		"é", "e", "è", "e", "ê", "e", "ë", "e",
		"à", "a", "â", "a", "ô", "o", "î", "i", "ï", "i",
		"û", "u", "ù", "u", "ü", "u", "ç", "c", "'", "-",
	)
	s = replacer.Replace(s)
	s = strings.Trim(slugRe.ReplaceAllString(s, "-"), "-")
	return fmt.Sprintf("%s-%d", s, id)
}
```

- [ ] **Step 4 : vérifier le succès**

Run : `cd services/api && go test ./internal/importer/`
Attendu : PASS

Note : si `TestCleanRef` échoue sur `"E5"` (le motif `GT[A-Za-z]{0,3}` ne doit PAS l'attraper — vérifier que la regex est bien ancrée et que l'alternative ne déborde pas), corriger la regex, pas le test.

- [ ] **Step 5 : commit**

```bash
git add services/api/internal/importer/filters.go services/api/internal/importer/filters_test.go
git commit -m "feat(api): importer — barre de qualité (noms, refs, vraisemblance)"
```

---

### Task 3 : Cache disque JSON

**Files:**
- Create: `services/api/internal/importer/cache.go`
- Test: `services/api/internal/importer/cache_test.go`

**Interfaces:**
- Produces: `type Cache struct{ Dir string }`, `func (c *Cache) Get(key string, v any) (bool, error)`, `func (c *Cache) Put(key string, v any) error` — `key` est un chemin relatif avec `/` (ex. `"tuiles/45.50_6.00.json"`), les sous-dossiers sont créés à la volée, l'écriture est atomique (tmp + rename).

- [ ] **Step 1 : écrire les tests qui échouent**

```go
package importer

import "testing"

func TestCacheAllerRetour(t *testing.T) {
	c := &Cache{Dir: t.TempDir()}
	in := map[string]int{"a": 1}
	if err := c.Put("tuiles/45.50_6.00.json", in); err != nil {
		t.Fatalf("Put : %v", err)
	}
	var out map[string]int
	hit, err := c.Get("tuiles/45.50_6.00.json", &out)
	if err != nil || !hit || out["a"] != 1 {
		t.Fatalf("Get : hit=%v err=%v out=%v", hit, err, out)
	}
}

func TestCacheAbsent(t *testing.T) {
	c := &Cache{Dir: t.TempDir()}
	var out map[string]int
	hit, err := c.Get("inconnu.json", &out)
	if err != nil || hit {
		t.Fatalf("clé absente : hit=%v err=%v, attendu false/nil", hit, err)
	}
}
```

- [ ] **Step 2 : vérifier l'échec**

Run : `cd services/api && go test ./internal/importer/ -run TestCache`
Attendu : FAIL (`undefined: Cache`)

- [ ] **Step 3 : implémenter**

```go
package importer

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
)

// Cache : cache disque JSON du pipeline (réponses Overpass par tuile,
// cours d'eau, marqueurs de reprise). Un run interrompu repart d'ici ;
// supprimer le répertoire force un rafraîchissement complet.
type Cache struct {
	Dir string
}

func (c *Cache) path(key string) string {
	return filepath.Join(c.Dir, filepath.FromSlash(key))
}

// Get renvoie (false, nil) si la clé est absente.
func (c *Cache) Get(key string, v any) (bool, error) {
	data, err := os.ReadFile(c.path(key))
	if errors.Is(err, os.ErrNotExist) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if err := json.Unmarshal(data, v); err != nil {
		return false, err
	}
	return true, nil
}

// Put écrit de façon atomique (tmp + rename) : un run tué en pleine
// écriture ne laisse pas d'entrée corrompue.
func (c *Cache) Put(key string, v any) error {
	p := c.path(key)
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return err
	}
	data, err := json.Marshal(v)
	if err != nil {
		return err
	}
	tmp := p + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, p)
}
```

- [ ] **Step 4 : vérifier le succès**

Run : `cd services/api && go test ./internal/importer/`
Attendu : PASS

- [ ] **Step 5 : commit**

```bash
git add services/api/internal/importer/cache.go services/api/internal/importer/cache_test.go
git commit -m "feat(api): importer — cache disque JSON avec écriture atomique"
```

---

### Task 4 : Client altimétrie IGN

**Files:**
- Create: `services/api/internal/importer/elevation.go`
- Test: `services/api/internal/importer/elevation_test.go`

**Interfaces:**
- Consumes: `seed.Point` (`enpleinair/api/internal/seed`)
- Produces: `type IGNElevation struct{ Client *http.Client; BaseURL string; Sleep time.Duration }`, `func (f *IGNElevation) Elevations(ctx context.Context, points []seed.Point) ([]float64, error)`, `func sleepCtx(ctx context.Context, d time.Duration)` (helper partagé du package)

- [ ] **Step 1 : écrire les tests qui échouent**

```go
package importer

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"enpleinair/api/internal/seed"
)

func TestElevationsParLots(t *testing.T) {
	var counts []int
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		lons := strings.Split(r.URL.Query().Get("lon"), "|")
		counts = append(counts, len(lons))
		elevs := make([]string, len(lons))
		for i := range elevs {
			elevs[i] = fmt.Sprintf("%d", 1000+i)
		}
		fmt.Fprintf(w, `{"elevations":[%s]}`, strings.Join(elevs, ","))
	}))
	defer srv.Close()

	pts := make([]seed.Point, 200)
	for i := range pts {
		pts[i] = seed.Point{Lat: 45.9, Lng: 6.8 + float64(i)*0.0001}
	}
	f := &IGNElevation{BaseURL: srv.URL}
	elevs, err := f.Elevations(context.Background(), pts)
	if err != nil {
		t.Fatalf("Elevations : %v", err)
	}
	if len(elevs) != 200 {
		t.Fatalf("len = %d, attendu 200", len(elevs))
	}
	if len(counts) != 2 || counts[0] != 150 || counts[1] != 50 {
		t.Fatalf("lots = %v, attendu [150 50]", counts)
	}
	if elevs[0] != 1000 || elevs[150] != 1000 {
		t.Fatalf("ordre des lots : elevs[0]=%v elevs[150]=%v", elevs[0], elevs[150])
	}
}

func TestElevationsRetryPuisErreur(t *testing.T) {
	tries := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		tries++
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer srv.Close()

	f := &IGNElevation{BaseURL: srv.URL}
	_, err := f.Elevations(context.Background(), []seed.Point{{Lat: 45.9, Lng: 6.8}})
	if err == nil {
		t.Fatal("erreur attendue après épuisement des tentatives")
	}
	if tries != 3 {
		t.Fatalf("tentatives = %d, attendu 3", tries)
	}
}

func TestElevationsReponseIncomplete(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, `{"elevations":[1.0]}`)
	}))
	defer srv.Close()

	f := &IGNElevation{BaseURL: srv.URL}
	_, err := f.Elevations(context.Background(), []seed.Point{{Lat: 45.9, Lng: 6.8}, {Lat: 45.91, Lng: 6.81}})
	if err == nil {
		t.Fatal("réponse incomplète : erreur attendue")
	}
}
```

- [ ] **Step 2 : vérifier l'échec**

Run : `cd services/api && go test ./internal/importer/ -run TestElevations`
Attendu : FAIL (`undefined: IGNElevation`)

- [ ] **Step 3 : implémenter**

```go
package importer

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"enpleinair/api/internal/seed"
)

// Altimétrie IGN Géoplateforme (RGE ALTI, ~1-5 m de résolution) — remplace
// Open-Meteo (~90 m) du seed pilote : c'est elle qui rend les dénivelés
// crédibles. Service public sans clé, lots de 150 points par requête GET.
const (
	defaultAltiURL = "https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json"
	altiBatch      = 150
	altiAttempts   = 3
)

// IGNElevation interroge le service de calcul altimétrique IGN.
// BaseURL surchargée en test ; Sleep = pause entre lots et base du backoff
// (0 en test).
type IGNElevation struct {
	Client  *http.Client
	BaseURL string
	Sleep   time.Duration
}

func (f *IGNElevation) Elevations(ctx context.Context, points []seed.Point) ([]float64, error) {
	client := f.Client
	if client == nil {
		client = &http.Client{Timeout: 30 * time.Second}
	}
	base := f.BaseURL
	if base == "" {
		base = defaultAltiURL
	}
	out := make([]float64, 0, len(points))
	for start := 0; start < len(points); start += altiBatch {
		end := min(start+altiBatch, len(points))
		batch, err := f.fetchBatch(ctx, client, base, points[start:end])
		if err != nil {
			return nil, err
		}
		out = append(out, batch...)
		if end < len(points) {
			sleepCtx(ctx, f.Sleep)
		}
	}
	return out, nil
}

func (f *IGNElevation) fetchBatch(ctx context.Context, client *http.Client, base string, pts []seed.Point) ([]float64, error) {
	lons := make([]string, len(pts))
	lats := make([]string, len(pts))
	for i, p := range pts {
		lons[i] = fmt.Sprintf("%.6f", p.Lng)
		lats[i] = fmt.Sprintf("%.6f", p.Lat)
	}
	u := fmt.Sprintf("%s?lon=%s&lat=%s&resource=ign_rge_alti_wld&zonly=true",
		base, strings.Join(lons, "|"), strings.Join(lats, "|"))

	var lastErr error
	for attempt := 0; attempt < altiAttempts; attempt++ {
		if attempt > 0 {
			sleepCtx(ctx, f.Sleep*time.Duration(1<<attempt))
		}
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		elevs, err := fetchAltiOnce(ctx, client, u, len(pts))
		if err == nil {
			return elevs, nil
		}
		lastErr = err
	}
	return nil, fmt.Errorf("altimétrie IGN : %w", lastErr)
}

func fetchAltiOnce(ctx context.Context, client *http.Client, u string, want int) ([]float64, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return nil, err
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 300))
		return nil, fmt.Errorf("statut %d : %s", resp.StatusCode, body)
	}
	var out struct {
		Elevations []float64 `json:"elevations"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, err
	}
	if len(out.Elevations) != want {
		return nil, fmt.Errorf("réponse incomplète (%d/%d points)", len(out.Elevations), want)
	}
	return out.Elevations, nil
}

// sleepCtx dort d, interruptible par le contexte. d <= 0 : retour immédiat
// (les tests passent Sleep = 0).
func sleepCtx(ctx context.Context, d time.Duration) {
	if d <= 0 {
		return
	}
	select {
	case <-ctx.Done():
	case <-time.After(d):
	}
}
```

- [ ] **Step 4 : vérifier le succès**

Run : `cd services/api && go test ./internal/importer/`
Attendu : PASS

- [ ] **Step 5 : commit**

```bash
git add services/api/internal/importer/elevation.go services/api/internal/importer/elevation_test.go
git commit -m "feat(api): importer — altimétrie IGN RGE ALTI par lots de 150 points"
```

---

### Task 5 : Fetcher Overpass des relations par tuile (avec cache)

**Files:**
- Create: `services/api/internal/importer/overpass.go`
- Test: `services/api/internal/importer/overpass_test.go`

**Interfaces:**
- Consumes: `Cache` (Task 3), `BBox` (Task 1), `seed.Point`, `sleepCtx` (Task 4)
- Produces: `type Relation struct{ ID int64; Tags map[string]string; Ways [][]seed.Point }`, `type OverpassTiles struct{ Client *http.Client; BaseURL string; Cache *Cache; Sleep time.Duration }`, `func (f *OverpassTiles) Relations(ctx context.Context, key string, b BBox) ([]Relation, error)`

- [ ] **Step 1 : écrire les tests qui échouent**

```go
package importer

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
)

const overpassFixture = `{"elements":[
 {"id":101,"tags":{"name":"Col de Tricot","route":"hiking"},"members":[
   {"type":"way","role":"","geometry":[{"lat":45.85,"lon":6.75},{"lat":45.86,"lon":6.76}]},
   {"type":"way","role":"alternative","geometry":[{"lat":45.9,"lon":6.8},{"lat":45.91,"lon":6.81}]},
   {"type":"node","role":"","geometry":null}]},
 {"id":102,"tags":{"name":"Tour des Fiz","route":"hiking"},"members":[
   {"type":"way","role":"forward","geometry":[{"lat":46.0,"lon":6.7},{"lat":46.01,"lon":6.71}]}]}
]}`

func TestRelationsParseEtFiltreLesRoles(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, overpassFixture)
	}))
	defer srv.Close()

	f := &OverpassTiles{BaseURL: srv.URL, Cache: &Cache{Dir: t.TempDir()}}
	rels, err := f.Relations(context.Background(), "45.50_6.50", BBox{45.5, 6.5, 46.0, 7.0})
	if err != nil {
		t.Fatalf("Relations : %v", err)
	}
	if len(rels) != 2 {
		t.Fatalf("len = %d, attendu 2", len(rels))
	}
	if rels[0].ID != 101 || rels[0].Tags["name"] != "Col de Tricot" {
		t.Fatalf("rels[0] = %+v", rels[0])
	}
	// Le membre "alternative" et le node sont écartés : 1 seul way retenu.
	if len(rels[0].Ways) != 1 || len(rels[0].Ways[0]) != 2 {
		t.Fatalf("Ways = %v, attendu 1 way de 2 points", rels[0].Ways)
	}
}

func TestRelationsUtiliseLeCache(t *testing.T) {
	hits := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits++
		fmt.Fprint(w, overpassFixture)
	}))
	defer srv.Close()

	f := &OverpassTiles{BaseURL: srv.URL, Cache: &Cache{Dir: t.TempDir()}}
	for i := 0; i < 2; i++ {
		if _, err := f.Relations(context.Background(), "45.50_6.50", BBox{45.5, 6.5, 46.0, 7.0}); err != nil {
			t.Fatalf("appel %d : %v", i, err)
		}
	}
	if hits != 1 {
		t.Fatalf("hits serveur = %d, attendu 1 (2e appel servi par le cache)", hits)
	}
}

func TestRelationsRetrySur429(t *testing.T) {
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if calls == 1 {
			w.WriteHeader(http.StatusTooManyRequests)
			return
		}
		fmt.Fprint(w, overpassFixture)
	}))
	defer srv.Close()

	f := &OverpassTiles{BaseURL: srv.URL, Cache: &Cache{Dir: t.TempDir()}}
	rels, err := f.Relations(context.Background(), "45.50_6.50", BBox{45.5, 6.5, 46.0, 7.0})
	if err != nil || len(rels) != 2 {
		t.Fatalf("retry : err=%v len=%d, attendu 2 relations après 429", err, len(rels))
	}
}
```

- [ ] **Step 2 : vérifier l'échec**

Run : `cd services/api && go test ./internal/importer/ -run TestRelations`
Attendu : FAIL (`undefined: OverpassTiles`)

- [ ] **Step 3 : implémenter**

Note : le racing de miroirs d'`internal/trails/overpass.go` est taillé pour de petites requêtes d'enrichissement (timeout 7 s) — inadapté aux grosses tuiles (réponses de dizaines de Mo, > 1 min). D'où un client dédié : miroirs essayés séquentiellement, 2 tentatives chacun, timeouts longs.

```go
package importer

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"enpleinair/api/internal/seed"
)

// Miroirs Overpass publics — OSM-FR en tête (hébergé en France, le plus
// réactif sur nos emprises ; même constat que internal/trails/overpass.go).
var tileMirrors = []string{
	"https://overpass.openstreetmap.fr/api/interpreter",
	"https://overpass-api.de/api/interpreter",
	"https://overpass.kumi.systems/api/interpreter",
}

// L'étiquette Overpass exige un User-Agent identifiable.
const tileUserAgent = "EnPleinAir-import/1.0 (catalogue massifs France)"

// Relation est une relation route=hiking prête à assembler : ses membres
// way aux rôles principaux ("", main, forward, backward), dans l'ordre.
type Relation struct {
	ID   int64
	Tags map[string]string
	Ways [][]seed.Point
}

// OverpassTiles télécharge les relations de randonnée d'une tuile, avec
// cache disque de la réponse brute (clé = coordonnées de la tuile) :
// un run interrompu ne réinterroge pas Overpass.
type OverpassTiles struct {
	Client  *http.Client
	BaseURL string        // tests : utilisé seul à la place des miroirs
	Cache   *Cache        // optionnel
	Sleep   time.Duration // pause après chaque requête réelle (0 en test)
}

func (f *OverpassTiles) Relations(ctx context.Context, key string, b BBox) ([]Relation, error) {
	cacheKey := "tuiles/" + key + ".json"
	var raw json.RawMessage
	hit := false
	if f.Cache != nil {
		h, err := f.Cache.Get(cacheKey, &raw)
		if err != nil {
			return nil, err
		}
		hit = h
	}
	if !hit {
		data, err := f.fetch(ctx, b)
		if err != nil {
			return nil, err
		}
		raw = data
		if f.Cache != nil {
			if err := f.Cache.Put(cacheKey, raw); err != nil {
				return nil, err
			}
		}
		sleepCtx(ctx, f.Sleep)
	}
	return parseRelations(raw)
}

func (f *OverpassTiles) fetch(ctx context.Context, b BBox) ([]byte, error) {
	client := f.Client
	if client == nil {
		// Les tuiles denses (Alpes) dépassent la minute de calcul serveur.
		client = &http.Client{Timeout: 5 * time.Minute}
	}
	endpoints := tileMirrors
	if f.BaseURL != "" {
		endpoints = []string{f.BaseURL}
	}
	query := fmt.Sprintf(
		`[out:json][timeout:180];relation["route"="hiking"]["name"](%.4f,%.4f,%.4f,%.4f);out body geom;`,
		b.MinLat, b.MinLng, b.MaxLat, b.MaxLng)
	body := url.Values{"data": {query}}.Encode()

	var lastErr error
	for _, ep := range endpoints {
		for attempt := 0; attempt < 2; attempt++ {
			if attempt > 0 {
				sleepCtx(ctx, f.Sleep*4) // backoff avant la 2e tentative
			}
			if err := ctx.Err(); err != nil {
				return nil, err
			}
			data, err := fetchTileOnce(ctx, client, ep, body)
			if err == nil {
				return data, nil
			}
			lastErr = err
		}
	}
	return nil, fmt.Errorf("overpass injoignable : %w", lastErr)
}

func fetchTileOnce(ctx context.Context, client *http.Client, endpoint, body string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("User-Agent", tileUserAgent)
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 300))
		return nil, fmt.Errorf("%s : statut %d : %s", endpoint, resp.StatusCode, b)
	}
	return io.ReadAll(resp.Body)
}

func parseRelations(raw []byte) ([]Relation, error) {
	var out struct {
		Elements []struct {
			ID      int64             `json:"id"`
			Tags    map[string]string `json:"tags"`
			Members []struct {
				Type     string `json:"type"`
				Role     string `json:"role"`
				Geometry []struct {
					Lat float64 `json:"lat"`
					Lon float64 `json:"lon"`
				} `json:"geometry"`
			} `json:"members"`
		} `json:"elements"`
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, fmt.Errorf("réponse overpass illisible : %w", err)
	}
	rels := make([]Relation, 0, len(out.Elements))
	for _, el := range out.Elements {
		var ways [][]seed.Point
		for _, m := range el.Members {
			if m.Type != "way" || len(m.Geometry) < 2 {
				continue
			}
			// Rôles secondaires (alternative, excursion, approach…) : hors
			// tracé principal.
			if m.Role != "" && m.Role != "main" && m.Role != "forward" && m.Role != "backward" {
				continue
			}
			w := make([]seed.Point, len(m.Geometry))
			for i, g := range m.Geometry {
				w[i] = seed.Point{Lat: g.Lat, Lng: g.Lon}
			}
			ways = append(ways, w)
		}
		rels = append(rels, Relation{ID: el.ID, Tags: el.Tags, Ways: ways})
	}
	return rels, nil
}
```

- [ ] **Step 4 : vérifier le succès**

Run : `cd services/api && go test ./internal/importer/`
Attendu : PASS

- [ ] **Step 5 : commit**

```bash
git add services/api/internal/importer/overpass.go services/api/internal/importer/overpass_test.go
git commit -m "feat(api): importer — relations hiking Overpass par tuile, avec cache"
```

---

### Task 6 : Décorateur cours d'eau en cache par tuile

**Files:**
- Create: `services/api/internal/importer/waterways_cache.go`
- Test: `services/api/internal/importer/waterways_cache_test.go`

**Interfaces:**
- Consumes: `trails.WaterwayFetcher` (`enpleinair/api/internal/trails`, signature : `Waterways(ctx, minLat, minLng, maxLat, maxLng float64) ([][]seed.Point, error)`), `AlignedTiles`, `Cache`, `sleepCtx`
- Produces: `type CachedWaterways struct{ Upstream trails.WaterwayFetcher; Cache *Cache; TileDeg float64; Sleep time.Duration }` qui implémente `trails.WaterwayFetcher`

- [ ] **Step 1 : écrire les tests qui échouent**

```go
package importer

import (
	"context"
	"testing"

	"enpleinair/api/internal/seed"
)

type fakeWaterways struct{ calls int }

func (f *fakeWaterways) Waterways(ctx context.Context, minLat, minLng, maxLat, maxLng float64) ([][]seed.Point, error) {
	f.calls++
	return [][]seed.Point{{{Lat: minLat, Lng: minLng}, {Lat: maxLat, Lng: maxLng}}}, nil
}

func TestCachedWaterwaysPartageLesTuiles(t *testing.T) {
	up := &fakeWaterways{}
	c := &CachedWaterways{Upstream: up, Cache: &Cache{Dir: t.TempDir()}, TileDeg: 0.25}

	// Deux sentiers voisins dans la même tuile 0,25° : un seul appel amont.
	if _, err := c.Waterways(context.Background(), 45.51, 6.51, 45.60, 6.60); err != nil {
		t.Fatalf("1er appel : %v", err)
	}
	if _, err := c.Waterways(context.Background(), 45.55, 6.55, 45.70, 6.70); err != nil {
		t.Fatalf("2e appel : %v", err)
	}
	// 1er appel : tuile 45.50/6.50. 2e : 45.50/6.50 (cache) + 45.50/6.75 ?
	// Non — 45.70/6.70 reste dans 45.50..45.75/6.50..6.75 : toujours 1 tuile.
	if up.calls != 1 {
		t.Fatalf("appels amont = %d, attendu 1", up.calls)
	}

	// Une emprise à cheval sur deux tuiles en longitude : 1 appel de plus.
	lines, err := c.Waterways(context.Background(), 45.51, 6.70, 45.60, 6.80)
	if err != nil {
		t.Fatalf("3e appel : %v", err)
	}
	if up.calls != 2 {
		t.Fatalf("appels amont = %d, attendu 2", up.calls)
	}
	if len(lines) != 2 { // les lignes des deux tuiles sont concaténées
		t.Fatalf("lignes = %d, attendu 2", len(lines))
	}
}
```

- [ ] **Step 2 : vérifier l'échec**

Run : `cd services/api && go test ./internal/importer/ -run TestCachedWaterways`
Attendu : FAIL (`undefined: CachedWaterways`)

- [ ] **Step 3 : implémenter**

```go
package importer

import (
	"context"
	"fmt"
	"time"

	"enpleinair/api/internal/seed"
	"enpleinair/api/internal/trails"
)

// CachedWaterways décore un trails.WaterwayFetcher d'un cache disque par
// tuile alignée : les sentiers d'une même vallée partagent leurs cours
// d'eau au lieu de déclencher chacun une requête Overpass (c'était le
// coût dominant du seed pilote).
type CachedWaterways struct {
	Upstream trails.WaterwayFetcher
	Cache    *Cache
	TileDeg  float64       // 0.25 en prod
	Sleep    time.Duration // pause après chaque requête amont réelle
}

// Vérification statique : CachedWaterways reste substituable à l'amont.
var _ trails.WaterwayFetcher = (*CachedWaterways)(nil)

func (c *CachedWaterways) Waterways(ctx context.Context, minLat, minLng, maxLat, maxLng float64) ([][]seed.Point, error) {
	var out [][]seed.Point
	for _, tile := range AlignedTiles(BBox{minLat, minLng, maxLat, maxLng}, c.TileDeg) {
		key := fmt.Sprintf("eau/%.2f_%.2f.json", tile.MinLat, tile.MinLng)
		var lines [][]seed.Point
		hit, err := c.Cache.Get(key, &lines)
		if err != nil {
			return nil, err
		}
		if !hit {
			lines, err = c.Upstream.Waterways(ctx, tile.MinLat, tile.MinLng, tile.MaxLat, tile.MaxLng)
			if err != nil {
				return nil, err
			}
			if err := c.Cache.Put(key, lines); err != nil {
				return nil, err
			}
			sleepCtx(ctx, c.Sleep)
		}
		out = append(out, lines...)
	}
	return out, nil
}
```

- [ ] **Step 4 : vérifier le succès**

Run : `cd services/api && go test ./internal/importer/`
Attendu : PASS

- [ ] **Step 5 : commit**

```bash
git add services/api/internal/importer/waterways_cache.go services/api/internal/importer/waterways_cache_test.go
git commit -m "feat(api): importer — cours d'eau Overpass mis en cache par tuile"
```

---

### Task 7 : Store — upsert et purge soft-delete (intégration)

**Files:**
- Create: `services/api/internal/importer/store.go`
- Test: `services/api/internal/importer/store_pg_test.go`

**Interfaces:**
- Consumes: `seed.Point`, `Slugify`/`CleanRef` (Task 2), `BBox` (Task 1)
- Produces: `type TrailInput struct{ OSMID int64; Name, Ref, Description string; Line []seed.Point; LengthM, AscentM, DescentM float64; DurationMin, Effort int; Profile [][2]float64 }`, `type Store struct{ Pool *pgxpool.Pool }`, `func NewStore(pool *pgxpool.Pool) *Store`, `func (s *Store) UpsertTrail(ctx context.Context, in TrailInput) (string, error)`, `func (s *Store) PurgeMissing(ctx context.Context, boxes []BBox, kept []int64) (int64, error)`

- [ ] **Step 1 : écrire le test d'intégration qui échoue**

Prérequis local : `make db-up` (le test se skippe sans `TEST_DATABASE_URL`, comme partout ailleurs). Le package importer TRUNCATE `epa_test` comme `auth` et `trails` — le `-p 1` de `make test-integration` couvre déjà ce cas.

```go
package importer

import (
	"context"
	"database/sql"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"

	"enpleinair/api/internal/seed"
)

// Fixtures : deux sentiers catalogue dans la zone purgée (osm 201 et 202),
// un sentier catalogue hors zone (osm 204, lat 50) et une trace utilisateur
// (owner_id non NULL, osm NULL) dans la zone.
const fixturesSQL = `
INSERT INTO users (id, email) VALUES
 ('00000000-0000-0000-0000-000000000001', 'rando@example.fr');
INSERT INTO trails (osm_relation_id, slug, name, description, geom, geom_simplified, length_m) VALUES
 (201, 'balcon-201', 'Balcon', '',
  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.89 45.93))', 4326),
  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.89 45.93))', 4326), 2500),
 (202, 'crete-202', 'Crête', '',
  ST_GeomFromText('MULTILINESTRING((6.70 45.95,6.72 45.96))', 4326),
  ST_GeomFromText('MULTILINESTRING((6.70 45.95,6.72 45.96))', 4326), 3000),
 (204, 'plaine-204', 'Plaine du Nord', '',
  ST_GeomFromText('MULTILINESTRING((3.00 50.00,3.02 50.01))', 4326),
  ST_GeomFromText('MULTILINESTRING((3.00 50.00,3.02 50.01))', 4326), 4000);
INSERT INTO trails (owner_id, visibility, slug, name, description, geom, geom_simplified, length_m) VALUES
 ('00000000-0000-0000-0000-000000000001', 'public', 'trace-perso', 'Ma trace', '',
  ST_GeomFromText('MULTILINESTRING((6.80 45.90,6.82 45.91))', 4326),
  ST_GeomFromText('MULTILINESTRING((6.80 45.90,6.82 45.91))', 4326), 5000);
`

func newTestPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL absente : test d'intégration skippé")
	}
	sqlDB, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatalf("ouverture : %v", err)
	}
	t.Cleanup(func() { _ = sqlDB.Close() })
	goose.SetLogger(goose.NopLogger())
	if err := goose.SetDialect("postgres"); err != nil {
		t.Fatalf("goose : %v", err)
	}
	if err := goose.Up(sqlDB, "../../migrations"); err != nil {
		t.Fatalf("migrations : %v", err)
	}
	for _, stmt := range []string{`TRUNCATE users CASCADE`, `TRUNCATE trails CASCADE`, fixturesSQL} {
		if _, err := sqlDB.Exec(stmt); err != nil {
			t.Fatalf("fixtures : %v", err)
		}
	}
	pool, err := pgxpool.New(context.Background(), url)
	if err != nil {
		t.Fatalf("pool : %v", err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func chamonixBox() BBox { return BBox{45.5, 6.5, 46.2, 7.2} }

func lineFixture() []seed.Point {
	return []seed.Point{{Lat: 45.92, Lng: 6.87}, {Lat: 45.925, Lng: 6.88}, {Lat: 45.93, Lng: 6.89}}
}

func TestPgUpsertPuisPurge(t *testing.T) {
	pool := newTestPool(t)
	store := NewStore(pool)
	ctx := context.Background()

	// Ré-import de 201 : mise à jour en place (même ligne, nouveau nom).
	id201, err := store.UpsertTrail(ctx, TrailInput{
		OSMID: 201, Name: "Balcon de Chamonix", Ref: "GR 5", Description: "Belle boucle.",
		Line: lineFixture(), LengthM: 2600, AscentM: 300, DescentM: 300,
		DurationMin: 95, Effort: 1, Profile: [][2]float64{{0, 1000}, {2600, 1100}},
	})
	if err != nil {
		t.Fatalf("upsert 201 : %v", err)
	}
	var name string
	if err := pool.QueryRow(ctx, `SELECT name FROM trails WHERE osm_relation_id = 201`).Scan(&name); err != nil || name != "Balcon de Chamonix" {
		t.Fatalf("201 : name=%q err=%v", name, err)
	}

	// Nouveau sentier 203.
	if _, err := store.UpsertTrail(ctx, TrailInput{
		OSMID: 203, Name: "Lac Blanc", Line: lineFixture(),
		LengthM: 8000, AscentM: 900, DescentM: 900, DurationMin: 300, Effort: 3,
		Profile: [][2]float64{{0, 1400}, {8000, 2300}},
	}); err != nil {
		t.Fatalf("upsert 203 : %v", err)
	}

	// Purge : 202 (catalogue, dans la zone, absent de kept) est soft-supprimé ;
	// 201/203 (kept), 204 (hors zone) et la trace utilisateur sont intacts.
	n, err := store.PurgeMissing(ctx, []BBox{chamonixBox()}, []int64{201, 203})
	if err != nil {
		t.Fatalf("purge : %v", err)
	}
	if n != 1 {
		t.Fatalf("purgés = %d, attendu 1", n)
	}
	var deleted int
	if err := pool.QueryRow(ctx,
		`SELECT count(*) FROM trails WHERE deleted_at IS NOT NULL`).Scan(&deleted); err != nil || deleted != 1 {
		t.Fatalf("soft-supprimés = %d (err %v), attendu 1", deleted, err)
	}
	var slug string
	if err := pool.QueryRow(ctx,
		`SELECT slug FROM trails WHERE deleted_at IS NOT NULL`).Scan(&slug); err != nil || slug != "crete-202" {
		t.Fatalf("purgé = %q (err %v), attendu crete-202", slug, err)
	}

	// Ré-import de 202 : le soft-delete est levé.
	if _, err := store.UpsertTrail(ctx, TrailInput{
		OSMID: 202, Name: "Crête des Aiguilles", Line: lineFixture(),
		LengthM: 3100, AscentM: 200, DescentM: 200, DurationMin: 70, Effort: 1,
		Profile: [][2]float64{{0, 1200}, {3100, 1400}},
	}); err != nil {
		t.Fatalf("ré-import 202 : %v", err)
	}
	if err := pool.QueryRow(ctx,
		`SELECT count(*) FROM trails WHERE deleted_at IS NOT NULL`).Scan(&deleted); err != nil || deleted != 0 {
		t.Fatalf("après ré-import : soft-supprimés = %d (err %v), attendu 0", deleted, err)
	}
	_ = id201

	// Garde-fou : kept vide → aucune purge (panne amont généralisée).
	n, err = store.PurgeMissing(ctx, []BBox{chamonixBox()}, nil)
	if err != nil || n != 0 {
		t.Fatalf("kept vide : n=%d err=%v, attendu 0/nil", n, err)
	}
}
```

- [ ] **Step 2 : vérifier l'échec**

Run : `cd services/api && TEST_DATABASE_URL=postgres://epa:epa@localhost:54322/epa_test go test ./internal/importer/ -run TestPgUpsertPuisPurge -v`
Attendu : FAIL (`undefined: NewStore`)

- [ ] **Step 3 : implémenter**

Le SQL d'upsert reprend celui de `cmd/seed/main.go:262-300`, avec trois ajouts : `description`, `deleted_at = NULL` dans le `ON CONFLICT` (un sentier purgé qui réapparaît dans OSM ressuscite), et le slug recalculé.

```go
package importer

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"

	"enpleinair/api/internal/seed"
)

// TrailInput est un sentier prêt à écrire : géométrie assemblée, stats et
// profil calculés, métadonnées déjà nettoyées (CleanRef, description).
type TrailInput struct {
	OSMID       int64
	Name        string
	Ref         string
	Description string
	Line        []seed.Point
	LengthM     float64
	AscentM     float64
	DescentM    float64
	DurationMin int
	Effort      int
	Profile     [][2]float64
}

// Store écrit le catalogue importé (sentiers OSM, owner_id NULL).
type Store struct {
	Pool *pgxpool.Pool
}

func NewStore(pool *pgxpool.Pool) *Store { return &Store{Pool: pool} }

// UpsertTrail insère ou met à jour par osm_relation_id, et lève un
// éventuel soft-delete : un sentier purgé à tort (ou revenu dans OSM)
// réapparaît au run suivant.
func (s *Store) UpsertTrail(ctx context.Context, in TrailInput) (string, error) {
	var wkt strings.Builder
	wkt.WriteString("MULTILINESTRING((")
	for i, p := range in.Line {
		if i > 0 {
			wkt.WriteString(",")
		}
		fmt.Fprintf(&wkt, "%.6f %.6f", p.Lng, p.Lat)
	}
	wkt.WriteString("))")

	profileJSON, err := json.Marshal(in.Profile)
	if err != nil {
		return "", err
	}

	var id string
	err = s.Pool.QueryRow(ctx, `
		INSERT INTO trails (osm_relation_id, slug, name, ref, description,
			geom, geom_simplified,
			length_m, ascent_m, descent_m, duration_est_min, effort_level, elevation_profile)
		VALUES ($1, $2, $3, NULLIF($4, ''), $5,
			ST_GeomFromText($6, 4326),
			ST_SimplifyPreserveTopology(ST_GeomFromText($6, 4326), 0.00005),
			$7, $8, $9, $10, $11, $12)
		ON CONFLICT (osm_relation_id) DO UPDATE SET
			slug = EXCLUDED.slug, name = EXCLUDED.name, ref = EXCLUDED.ref,
			description = EXCLUDED.description,
			geom = EXCLUDED.geom, geom_simplified = EXCLUDED.geom_simplified,
			length_m = EXCLUDED.length_m, ascent_m = EXCLUDED.ascent_m,
			descent_m = EXCLUDED.descent_m, duration_est_min = EXCLUDED.duration_est_min,
			effort_level = EXCLUDED.effort_level, elevation_profile = EXCLUDED.elevation_profile,
			deleted_at = NULL, imported_at = now()
		RETURNING id`,
		in.OSMID, Slugify(in.Name, in.OSMID), in.Name, in.Ref, in.Description, wkt.String(),
		int(in.LengthM), int(in.AscentM), int(in.DescentM), in.DurationMin, in.Effort, profileJSON).Scan(&id)
	return id, err
}

// PurgeMissing soft-supprime les sentiers catalogue des zones couvertes
// absents du dernier import complet. kept vide : refus (une panne amont
// généralisée ne doit pas vider un massif).
func (s *Store) PurgeMissing(ctx context.Context, boxes []BBox, kept []int64) (int64, error) {
	if len(boxes) == 0 || len(kept) == 0 {
		return 0, nil
	}
	var sb strings.Builder
	args := []any{kept}
	sb.WriteString(`
		UPDATE trails SET deleted_at = now()
		WHERE owner_id IS NULL AND osm_relation_id IS NOT NULL AND deleted_at IS NULL
		  AND NOT (osm_relation_id = ANY($1)) AND (`)
	for i, b := range boxes {
		if i > 0 {
			sb.WriteString(" OR ")
		}
		n := len(args)
		fmt.Fprintf(&sb, "ST_Intersects(geom, ST_MakeEnvelope($%d,$%d,$%d,$%d,4326))", n+1, n+2, n+3, n+4)
		args = append(args, b.MinLng, b.MinLat, b.MaxLng, b.MaxLat)
	}
	sb.WriteString(")")
	tag, err := s.Pool.Exec(ctx, sb.String(), args...)
	if err != nil {
		return 0, err
	}
	return tag.RowsAffected(), nil
}
```

- [ ] **Step 4 : vérifier le succès**

Run : `cd services/api && TEST_DATABASE_URL=postgres://epa:epa@localhost:54322/epa_test go test ./internal/importer/ -run TestPgUpsertPuisPurge -v`
Attendu : PASS
Run aussi : `cd services/api && go test ./internal/importer/` (sans DB : le test Pg se skippe, le reste passe)

- [ ] **Step 5 : commit**

```bash
git add services/api/internal/importer/store.go services/api/internal/importer/store_pg_test.go
git commit -m "feat(api): importer — upsert catalogue et purge soft-delete par zone"
```

---

### Task 8 : Orchestrateur Run

**Files:**
- Create: `services/api/internal/importer/run.go`
- Test: `services/api/internal/importer/run_test.go`

**Interfaces:**
- Consumes: tout ce qui précède + `seed.StitchWays(ways [][]Point) ([]Point, bool)`, `seed.Resample(line []Point, stepM float64) ([]Point, []float64)`, `seed.AscentDescent(elevations []float64, hysteresisM float64) (float64, float64)`, `seed.DurationDIN33466(lengthM, ascentM, descentM float64) int`, `seed.EffortLevel(lengthM, ascentM float64) int`, `seed.HaversineM(a, b Point) float64`
- Produces: `type RelationsFetcher interface{ Relations(ctx, key string, b BBox) ([]Relation, error) }`, `type ElevationFetcher interface{ Elevations(ctx, points []seed.Point) ([]float64, error) }`, `type TrailStore interface{ UpsertTrail(ctx, in TrailInput) (string, error); PurgeMissing(ctx, boxes []BBox, kept []int64) (int64, error) }`, `type EnrichFunc func(ctx context.Context, trailID string, samples []seed.Point, dists, elevations []float64)`, `type Config struct{ Massifs []Massif; TileDeg float64; Relations RelationsFetcher; Elevation ElevationFetcher; Store TrailStore; Cache *Cache; Enrich EnrichFunc }`, `type Stats struct{ Candidates, Imported, UpToDate, Rejected, SkippedErrors, TilesFailed, Purged int }`, `func Run(ctx context.Context, cfg Config) (Stats, error)`

- [ ] **Step 1 : écrire les tests qui échouent**

```go
package importer

import (
	"context"
	"errors"
	"testing"

	"enpleinair/api/internal/seed"
)

// bonneRelation : ~3,1 km à lat 45 (2 ways raccordables de ~1,57 km).
func bonneRelation(id int64, name string) Relation {
	return Relation{
		ID:   id,
		Tags: map[string]string{"name": name, "ref": "RW10", "description": "Jolie boucle."},
		Ways: [][]seed.Point{
			{{Lat: 45, Lng: 6.00}, {Lat: 45, Lng: 6.02}},
			{{Lat: 45, Lng: 6.02}, {Lat: 45, Lng: 6.04}},
		},
	}
}

type fakeRelations struct {
	byKey map[string][]Relation
	fail  map[string]bool
}

func (f *fakeRelations) Relations(ctx context.Context, key string, b BBox) ([]Relation, error) {
	if f.fail[key] {
		return nil, errors.New("panne overpass")
	}
	return f.byKey[key], nil
}

type fakeElevation struct{ err error }

func (f *fakeElevation) Elevations(ctx context.Context, pts []seed.Point) ([]float64, error) {
	if f.err != nil {
		return nil, f.err
	}
	out := make([]float64, len(pts))
	for i := range out {
		out[i] = 1000
	}
	return out, nil
}

type fakeStore struct {
	upserts     []TrailInput
	purgeKept   []int64
	purgeCalled bool
}

func (f *fakeStore) UpsertTrail(ctx context.Context, in TrailInput) (string, error) {
	f.upserts = append(f.upserts, in)
	return "id-fake", nil
}

func (f *fakeStore) PurgeMissing(ctx context.Context, boxes []BBox, kept []int64) (int64, error) {
	f.purgeCalled = true
	f.purgeKept = kept
	return 1, nil
}

// Un seul massif d'une tuile pour les tests : 45..45.5 / 6..6.5.
func massifTest() []Massif {
	return []Massif{{Key: "test", Name: "Test", Box: BBox{45.0, 6.0, 45.5, 6.5}}}
}

func TestRunImporteFiltreEtPurge(t *testing.T) {
	rels := &fakeRelations{byKey: map[string][]Relation{
		"45.00_6.00": {
			bonneRelation(1, "Col du Test"),
			bonneRelation(2, "boucle-du-lac-noir-export"), // nom-slug : rejeté
		},
	}}
	store := &fakeStore{}
	st, err := Run(context.Background(), Config{
		Massifs: massifTest(), Relations: rels,
		Elevation: &fakeElevation{}, Store: store,
	})
	if err != nil {
		t.Fatalf("Run : %v", err)
	}
	if st.Candidates != 2 || st.Imported != 1 || st.Rejected != 1 {
		t.Fatalf("stats = %+v, attendu 2 candidats / 1 importé / 1 rejeté", st)
	}
	if len(store.upserts) != 1 || store.upserts[0].Name != "Col du Test" {
		t.Fatalf("upserts = %+v", store.upserts)
	}
	// La ref technique RW10 est nettoyée, la description reprise.
	if store.upserts[0].Ref != "" || store.upserts[0].Description != "Jolie boucle." {
		t.Fatalf("métadonnées = ref %q / desc %q", store.upserts[0].Ref, store.upserts[0].Description)
	}
	if !store.purgeCalled || len(store.purgeKept) != 1 || store.purgeKept[0] != 1 {
		t.Fatalf("purge : called=%v kept=%v, attendu kept=[1]", store.purgeCalled, store.purgeKept)
	}
	if st.Purged != 1 {
		t.Fatalf("Purged = %d, attendu 1", st.Purged)
	}
}

func TestRunSautePurgeSiTuileEnEchec(t *testing.T) {
	// Massif de 2 tuiles : la seconde échoue → pas de purge.
	massifs := []Massif{{Key: "test", Name: "Test", Box: BBox{45.0, 6.0, 45.5, 7.0}}}
	rels := &fakeRelations{
		byKey: map[string][]Relation{"45.00_6.00": {bonneRelation(1, "Col du Test")}},
		fail:  map[string]bool{"45.00_6.50": true},
	}
	store := &fakeStore{}
	st, err := Run(context.Background(), Config{
		Massifs: massifs, Relations: rels,
		Elevation: &fakeElevation{}, Store: store,
	})
	if err != nil {
		t.Fatalf("Run : %v", err)
	}
	if st.TilesFailed != 1 || store.purgeCalled {
		t.Fatalf("tuile en échec : TilesFailed=%d purgeCalled=%v, attendu 1/false", st.TilesFailed, store.purgeCalled)
	}
}

func TestRunPanneAltimetrieProtegeDeLaPurge(t *testing.T) {
	rels := &fakeRelations{byKey: map[string][]Relation{
		"45.00_6.00": {bonneRelation(1, "Col du Test")},
	}}
	store := &fakeStore{}
	st, err := Run(context.Background(), Config{
		Massifs: massifTest(), Relations: rels,
		Elevation: &fakeElevation{err: errors.New("ign en panne")}, Store: store,
	})
	if err != nil {
		t.Fatalf("Run : %v", err)
	}
	// Sauté pour panne amont : pas importé, mais compté dans kept — le
	// sentier existant en base ne doit pas être purgé pour une panne IGN.
	if st.SkippedErrors != 1 || st.Imported != 0 {
		t.Fatalf("stats = %+v", st)
	}
	if len(store.purgeKept) != 1 || store.purgeKept[0] != 1 {
		t.Fatalf("kept = %v, attendu [1]", store.purgeKept)
	}
}

func TestRunRepriseViaMarqueurs(t *testing.T) {
	rels := &fakeRelations{byKey: map[string][]Relation{
		"45.00_6.00": {bonneRelation(1, "Col du Test")},
	}}
	store := &fakeStore{}
	cache := &Cache{Dir: t.TempDir()}
	cfg := Config{Massifs: massifTest(), Relations: rels,
		Elevation: &fakeElevation{}, Store: store, Cache: cache}

	if _, err := Run(context.Background(), cfg); err != nil {
		t.Fatalf("run 1 : %v", err)
	}
	st2, err := Run(context.Background(), cfg)
	if err != nil {
		t.Fatalf("run 2 : %v", err)
	}
	if st2.UpToDate != 1 || st2.Imported != 0 || len(store.upserts) != 1 {
		t.Fatalf("reprise : stats=%+v upserts=%d, attendu 1 à jour / 1 seul upsert au total", st2, len(store.upserts))
	}
	// Même à jour, la relation reste protégée de la purge.
	if len(store.purgeKept) != 1 || store.purgeKept[0] != 1 {
		t.Fatalf("kept = %v, attendu [1]", store.purgeKept)
	}
}

func TestRunDedoublonneEntreTuiles(t *testing.T) {
	// La même relation servie par deux tuiles : un seul import.
	massifs := []Massif{{Key: "test", Name: "Test", Box: BBox{45.0, 6.0, 45.5, 7.0}}}
	rels := &fakeRelations{byKey: map[string][]Relation{
		"45.00_6.00": {bonneRelation(1, "Col du Test")},
		"45.00_6.50": {bonneRelation(1, "Col du Test")},
	}}
	store := &fakeStore{}
	st, err := Run(context.Background(), Config{
		Massifs: massifs, Relations: rels,
		Elevation: &fakeElevation{}, Store: store,
	})
	if err != nil {
		t.Fatalf("Run : %v", err)
	}
	if st.Candidates != 1 || len(store.upserts) != 1 {
		t.Fatalf("dédoublonnage : candidats=%d upserts=%d, attendu 1/1", st.Candidates, len(store.upserts))
	}
}
```

- [ ] **Step 2 : vérifier l'échec**

Run : `cd services/api && go test ./internal/importer/ -run TestRun`
Attendu : FAIL (`undefined: Run`)

- [ ] **Step 3 : implémenter**

```go
package importer

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"log"
	"strconv"
	"strings"

	"enpleinair/api/internal/seed"
)

// Mêmes paramètres d'échantillonnage que le seed pilote.
const (
	sampleStepM = 100
	hysteresisM = 10
	profileSize = 100
	tileDegDflt = 0.5
)

// RelationsFetcher fournit les relations de randonnée d'une tuile
// (OverpassTiles en prod, fake en test). key identifie la tuile pour le
// cache et les logs.
type RelationsFetcher interface {
	Relations(ctx context.Context, key string, b BBox) ([]Relation, error)
}

// ElevationFetcher fournit l'altitude de chaque point échantillonné.
type ElevationFetcher interface {
	Elevations(ctx context.Context, points []seed.Point) ([]float64, error)
}

// TrailStore écrit le catalogue (Store en prod, fake en test).
type TrailStore interface {
	UpsertTrail(ctx context.Context, in TrailInput) (string, error)
	PurgeMissing(ctx context.Context, boxes []BBox, kept []int64) (int64, error)
}

// EnrichFunc calcule bivouacs et POI d'un sentier fraîchement écrit.
// Best-effort : elle logge ses échecs et ne bloque jamais l'import.
type EnrichFunc func(ctx context.Context, trailID string, samples []seed.Point, dists, elevations []float64)

// Config câble le pipeline. Cache nil = pas de reprise ; Enrich nil = pas
// d'enrichissement (tests).
type Config struct {
	Massifs   []Massif
	TileDeg   float64 // 0 = 0,5°
	Relations RelationsFetcher
	Elevation ElevationFetcher
	Store     TrailStore
	Cache     *Cache
	Enrich    EnrichFunc
}

// Stats résume un run pour le log final.
type Stats struct {
	Candidates    int // relations distinctes vues
	Imported      int // écrites (insert ou update)
	UpToDate      int // sautées : marqueur de reprise intact
	Rejected      int // écartées par la barre de qualité (purgeables)
	SkippedErrors int // sautées pour panne amont (protégées de la purge)
	TilesFailed   int // tuiles abandonnées (purge alors sautée)
	Purged        int // sentiers catalogue soft-supprimés
}

// Run déroule l'import massif par massif, tuile par tuile, puis purge le
// catalogue des zones couvertes — seulement si aucune tuile n'a échoué.
func Run(ctx context.Context, cfg Config) (Stats, error) {
	tileDeg := cfg.TileDeg
	if tileDeg == 0 {
		tileDeg = tileDegDflt
	}
	var st Stats
	seen := map[int64]bool{}
	var kept []int64
	for _, m := range cfg.Massifs {
		tiles := AlignedTiles(m.Box, tileDeg)
		log.Printf("massif %s : %d tuiles", m.Key, len(tiles))
		for _, tile := range tiles {
			if err := ctx.Err(); err != nil {
				return st, err
			}
			// Clé sans le massif : deux massifs qui se recouvrent (Jura/
			// Alpes) partagent la tuile, donc son cache.
			key := fmt.Sprintf("%.2f_%.2f", tile.MinLat, tile.MinLng)
			rels, err := cfg.Relations.Relations(ctx, key, tile)
			if err != nil {
				st.TilesFailed++
				log.Printf("  tuile %s abandonnée : %v", key, err)
				continue
			}
			for _, rel := range rels {
				if seen[rel.ID] {
					continue
				}
				seen[rel.ID] = true
				st.Candidates++
				keep, err := importOne(ctx, cfg, rel, &st)
				if err != nil {
					return st, err // erreur DB : inutile de continuer
				}
				if keep {
					kept = append(kept, rel.ID)
				}
			}
		}
	}
	if st.TilesFailed > 0 {
		log.Printf("purge sautée : %d tuiles en échec — relancer l'import pour compléter", st.TilesFailed)
		return st, nil
	}
	boxes := make([]BBox, len(cfg.Massifs))
	for i, m := range cfg.Massifs {
		boxes[i] = m.Box
	}
	n, err := cfg.Store.PurgeMissing(ctx, boxes, kept)
	if err != nil {
		return st, fmt.Errorf("purge : %w", err)
	}
	st.Purged = int(n)
	return st, nil
}

// importOne traite une relation. keep = true si elle doit être protégée de
// la purge (importée, à jour, ou sautée pour panne amont) ; false si la
// barre de qualité l'écarte. Seules les erreurs DB remontent.
func importOne(ctx context.Context, cfg Config, rel Relation, st *Stats) (bool, error) {
	name := strings.TrimSpace(rel.Tags["name"])
	if !IsHumanName(name) {
		st.Rejected++
		return false, nil
	}
	line, ok := seed.StitchWays(rel.Ways)
	if !ok {
		st.Rejected++
		log.Printf("  ignoré (tronçons discontinus) : %s", name)
		return false, nil
	}
	length := lineLength(line)
	if length < MinLengthM || length > MaxLengthM {
		st.Rejected++
		return false, nil
	}

	hash := relationHash(rel)
	markerKey := "fait/" + strconv.FormatInt(rel.ID, 10) + ".json"
	if cfg.Cache != nil {
		var prev string
		if hit, _ := cfg.Cache.Get(markerKey, &prev); hit && prev == hash {
			st.UpToDate++
			return true, nil
		}
	}

	samples, dists := seed.Resample(line, sampleStepM)
	elevations, err := cfg.Elevation.Elevations(ctx, samples)
	if err != nil {
		st.SkippedErrors++
		log.Printf("  altitude indisponible pour %s : %v", name, err)
		return true, nil // panne amont : ne pas purger l'existant
	}
	ascent, descent := seed.AscentDescent(elevations, hysteresisM)
	if !PlausibleAscent(length, ascent) {
		st.Rejected++
		log.Printf("  ignoré (D+ invraisemblable : %.0f m sur %.1f km) : %s", ascent, length/1000, name)
		return false, nil
	}
	duration := seed.DurationDIN33466(length, ascent, descent)
	effort := seed.EffortLevel(length, ascent)
	profile := buildProfile(dists, elevations, profileSize)

	id, err := cfg.Store.UpsertTrail(ctx, TrailInput{
		OSMID: rel.ID, Name: name,
		Ref:         CleanRef(rel.Tags["ref"]),
		Description: strings.TrimSpace(rel.Tags["description"]),
		Line:        line, LengthM: length, AscentM: ascent, DescentM: descent,
		DurationMin: duration, Effort: effort, Profile: profile,
	})
	if err != nil {
		return false, fmt.Errorf("insertion de %s : %w", name, err)
	}
	if cfg.Enrich != nil {
		cfg.Enrich(ctx, id, samples, dists, elevations)
	}
	if cfg.Cache != nil {
		_ = cfg.Cache.Put(markerKey, hash)
	}
	st.Imported++
	log.Printf("  ✓ %s — %.1f km, +%.0f m, -%.0f m, %d min, effort %d",
		name, length/1000, ascent, descent, duration, effort)
	return true, nil
}

// relationHash empreinte le contenu utile d'une relation : géométrie et
// métadonnées. Marqueur intact = rien à refaire au run suivant.
func relationHash(rel Relation) string {
	h := sha256.New()
	fmt.Fprintf(h, "%d|%s|%s|%s|", rel.ID, rel.Tags["name"], rel.Tags["ref"], rel.Tags["description"])
	for _, w := range rel.Ways {
		for _, p := range w {
			fmt.Fprintf(h, "%.6f,%.6f;", p.Lat, p.Lng)
		}
	}
	return hex.EncodeToString(h.Sum(nil))
}

func lineLength(line []seed.Point) float64 {
	total := 0.0
	for i := 1; i < len(line); i++ {
		total += seed.HaversineM(line[i-1], line[i])
	}
	return total
}

func buildProfile(dists, elevations []float64, size int) [][2]float64 {
	n := len(dists)
	if n == 0 {
		return nil
	}
	step := max(1, n/size)
	profile := make([][2]float64, 0, size+1)
	for i := 0; i < n; i += step {
		profile = append(profile, [2]float64{dists[i], elevations[i]})
	}
	if (n-1)%step != 0 {
		profile = append(profile, [2]float64{dists[n-1], elevations[n-1]})
	}
	return profile
}
```

- [ ] **Step 4 : vérifier le succès**

Run : `cd services/api && go test ./internal/importer/`
Attendu : PASS (tous les tests du package)

- [ ] **Step 5 : commit**

```bash
git add services/api/internal/importer/run.go services/api/internal/importer/run_test.go
git commit -m "feat(api): importer — orchestrateur avec reprise, dédoublonnage et purge conditionnelle"
```

---

### Task 9 : Binaire `cmd/import-trails`, suppression de `cmd/seed`, Makefile, .gitignore

**Files:**
- Create: `services/api/cmd/import-trails/main.go`
- Delete: `services/api/cmd/seed/main.go` (le dossier entier)
- Modify: `Makefile` (cibles `seed`, `seed-full`, `.PHONY`)
- Modify: `.gitignore`

**Interfaces:**
- Consumes: tout le package `importer` (Tasks 1–8), `trails.NewPgStore(pool)`, `trails.OverpassWaterways{}`, `trails.GeoplateformePois{}`, `trails.ComputeBivouacSpots(ctx, fetcher, points, dists, elevations)`, `trails.ComputeTrailPois(ctx, fetcher, points, dists)`, `(*trails.PgStore).ReplaceBivouacSpots(ctx, trailID, spots)`, `(*trails.PgStore).ReplacePois(ctx, trailID, pois)`

- [ ] **Step 1 : écrire `cmd/import-trails/main.go`**

```go
// Commande d'import du catalogue France : sentiers réels d'OpenStreetMap
// (Overpass, par tuiles de massif) enrichis d'altimétrie IGN, de
// suggestions de bivouac et de POI eau/camp. Relançable : caches disque
// et marqueurs de reprise dans -cache (défaut .import-cache/).
//
//	DATABASE_URL=postgres://... go run ./cmd/import-trails [-massifs alpes,jura] [-cache .import-cache]
package main

import (
	"context"
	"flag"
	"log"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"enpleinair/api/internal/importer"
	"enpleinair/api/internal/seed"
	"enpleinair/api/internal/trails"
)

func main() {
	massifsFlag := flag.String("massifs", "", "massifs à importer, séparés par des virgules (défaut : tous)")
	cacheFlag := flag.String("cache", ".import-cache", "répertoire de cache et de reprise")
	flag.Parse()

	ctx := context.Background()
	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		log.Fatal("DATABASE_URL est requise")
	}
	massifs, err := importer.ParseMassifs(*massifsFlag)
	if err != nil {
		log.Fatal(err)
	}
	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		log.Fatalf("connexion : %v", err)
	}
	defer pool.Close()

	cache := &importer.Cache{Dir: *cacheFlag}
	trailsStore := trails.NewPgStore(pool)
	waterways := &importer.CachedWaterways{
		Upstream: &trails.OverpassWaterways{},
		Cache:    cache,
		TileDeg:  0.25,
		Sleep:    time.Second, // politesse envers Overpass
	}
	poiFetcher := &trails.GeoplateformePois{}

	// Enrichissement best-effort, mêmes règles que l'ancien seed : un
	// échec amont ne doit ni interrompre l'import ni effacer les POI
	// déjà stockés.
	enrich := func(ctx context.Context, trailID string, samples []seed.Point, dists, elevations []float64) {
		spots, err := trails.ComputeBivouacSpots(ctx, waterways, samples, dists, elevations)
		if err != nil {
			log.Printf("  cours d'eau indisponibles, bivouacs sans critère eau : %v", err)
		}
		if err := trailsStore.ReplaceBivouacSpots(ctx, trailID, spots); err != nil {
			log.Printf("  enregistrement bivouacs échoué : %v", err)
		}
		pois, err := trails.ComputeTrailPois(ctx, poiFetcher, samples, dists)
		if err != nil {
			log.Printf("  POI amont indisponibles, POI existants conservés : %v", err)
			return
		}
		if err := trailsStore.ReplacePois(ctx, trailID, pois); err != nil {
			log.Printf("  enregistrement POI échoué : %v", err)
		}
	}

	stats, err := importer.Run(ctx, importer.Config{
		Massifs:   massifs,
		Relations: &importer.OverpassTiles{Cache: cache, Sleep: time.Second},
		Elevation: &importer.IGNElevation{Sleep: 200 * time.Millisecond},
		Store:     importer.NewStore(pool),
		Cache:     cache,
		Enrich:    enrich,
	})
	if err != nil {
		log.Fatalf("import : %v", err)
	}
	log.Printf("terminé : %d candidats, %d importés, %d à jour, %d rejetés (qualité), %d sautés (pannes), %d tuiles en échec, %d purgés",
		stats.Candidates, stats.Imported, stats.UpToDate, stats.Rejected,
		stats.SkippedErrors, stats.TilesFailed, stats.Purged)
}
```

- [ ] **Step 2 : supprimer `cmd/seed` et vérifier la compilation**

```bash
git rm -r services/api/cmd/seed
cd services/api && go build ./... && go vet ./...
```
Attendu : compilation propre, aucune référence restante à `cmd/seed` dans le code Go (`grep -rn "cmd/seed" services/api/` ne renvoie rien).

- [ ] **Step 3 : mettre à jour le Makefile**

Remplacer les cibles `seed` et `seed-full` (lignes ~35-43) par :

```makefile
import-trails: ## Importer le catalogue France par massifs (MASSIFS=alpes,vosges… ; défaut tous)
	cd services/api && DATABASE_URL="$(DATABASE_URL)" go run ./cmd/import-trails -massifs "$(MASSIFS)"
```

La cible `backfill` est conservée telle quelle. Mettre à jour la ligne `.PHONY` (ligne 10) : retirer `seed` et `seed-full`, ajouter `import-trails`.

- [ ] **Step 4 : mettre à jour `.gitignore`**

Ajouter sous la section « Données volumineuses » :

```
# Cache du pipeline d'import du catalogue (réponses Overpass, altimétrie)
.import-cache/
```

- [ ] **Step 5 : vérifier**

```bash
cd services/api && go build ./... && go test ./internal/importer/
make import-trails MASSIFS=inexistant 2>&1 | head -3   # doit afficher « massif inconnu » avec les clés valides
```

- [ ] **Step 6 : commit**

```bash
git add -A services/api/cmd Makefile .gitignore
git commit -m "feat(api): cmd/import-trails remplace le seed pilote Chamonix"
```

---

### Task 10 : Documentation (RAILWAY.md, tooling/osm-pipeline, CLAUDE.md)

**Files:**
- Modify: `deploy/RAILWAY.md` (§5 « Peupler la base »)
- Modify: `tooling/osm-pipeline/README.md`
- Modify: `CLAUDE.md` (ligne « Binaires » du backend Go)

- [ ] **Step 1 : `deploy/RAILWAY.md` §5**

Remplacer le bloc seed (lignes ~76-87) par :

```markdown
## 5. Peupler la base (optionnel)

Depuis le local, via le TCP proxy public — catalogue France par grands
massifs (Alpes, Pyrénées, Corse, Massif central, Vosges, Jura) :
```bash
DATABASE_URL="postgresql://epa:<pwd>@<proxy>:<port>/epa" \
  go run ./services/api/cmd/import-trails            # tous les massifs (~une nuit)
# ou un massif d'abord :
DATABASE_URL="..." go run ./services/api/cmd/import-trails -massifs vosges
```
L'import est relançable : caches et marqueurs de reprise dans
`.import-cache/` (gitignoré). Une interruption ne perd rien ; relancer la
même commande reprend où elle s'était arrêtée. En fin de run complet, les
sentiers catalogue des massifs couverts absents de l'import sont
soft-supprimés (`deleted_at`) — les traces utilisateurs ne sont jamais
touchées. Pour rafraîchir le catalogue plus tard : supprimer
`.import-cache/` puis relancer.

Chaque sentier est enrichi de ses POI (eau, camp) et spots de bivouac.
`cmd/backfill-spots` reste disponible pour recalculer cet enrichissement
sans réimporter le catalogue : [conserver le bloc existant]
```

Conserver la suite du §5 (backfill-spots, import-zones) telle quelle.

- [ ] **Step 2 : `tooling/osm-pipeline/README.md`**

Ajouter en tête (après le titre) :

```markdown
> **Statut (2026-08)** : le jalon 2 a finalement été livré sous la forme du
> pipeline hybride en ligne `services/api/cmd/import-trails` (Overpass par
> tuiles + altimétrie IGN + caches disque) — voir
> `docs/superpowers/specs/2026-08-05-import-catalogue-france-design.md`.
> Le pipeline hors-ligne décrit ci-dessous (PBF Geofabrik + osm2pgsql +
> RGE ALTI local) reste l'option envisagée pour une couverture France
> entière avec réimport mensuel automatisé. Rien n'en est implémenté.
```

- [ ] **Step 3 : `CLAUDE.md`**

Dans la section « Backend Go », remplacer la mention `cmd/seed (import OSM pilote)` par :

```markdown
- Binaires : `cmd/api` (serveur), `cmd/import-trails` (catalogue France par
  massifs : Overpass par tuiles + altimétrie IGN + cache/reprise dans
  `.import-cache/`), `cmd/backfill-spots`, `cmd/import-zones` (…)
```
(Conserver le reste de la ligne existante sur `import-zones` tel quel.)

- [ ] **Step 4 : commit**

```bash
git add deploy/RAILWAY.md tooling/osm-pipeline/README.md CLAUDE.md
git commit -m "docs: import-trails remplace le seed dans la doc de déploiement"
```

---

### Task 11 : Vérification en conditions réelles (Vosges local → prod → run complet)

Pas de TDD ici : c'est la validation de bout en bout de la spec. **Chaque étape doit être constatée avant de passer à la suivante** (skill superpowers:verification-before-completion).

- [ ] **Step 1 : run Vosges contre la DB locale**

```bash
make db-up migrate
cd services/api && DATABASE_URL=postgres://epa:epa@localhost:54322/epa \
  go run ./cmd/import-trails -massifs vosges
```
Attendu : plusieurs centaines de sentiers importés (log final `terminé : …`), zéro tuile en échec. Le run prend de l'ordre de 30-90 min (altimétrie throttlée).

- [ ] **Step 2 : contrôle qualité en base**

```bash
make psql
```
```sql
SELECT count(*) FROM trails WHERE deleted_at IS NULL;
SELECT name, ref, length_m/1000.0 AS km, ascent_m, duration_est_min, effort_level
  FROM trails WHERE deleted_at IS NULL ORDER BY random() LIMIT 15;
-- Vérifier : noms humains, refs NULL ou type « GR 53 », D+ cohérents avec la distance.
SELECT count(*) FROM bivouac_spots;   -- > 0
SELECT count(*) FROM trail_pois;      -- > 0
```

- [ ] **Step 3 : contrôle visuel dans l'app web**

`make api` + `pnpm --filter web dev`, puis parcourir `/sentiers` autour des Vosges (Hohneck, Ballon d'Alsace). Utiliser le skill scoped `apps/web:verify`. Vérifier : tracés qui suivent les sentiers sur le fond de carte, profils d'altitude lisses, durées crédibles.

- [ ] **Step 4 : run Vosges contre la prod**

Récupérer l'URL du TCP proxy Railway (service DB → Settings → Networking), puis :

```bash
cd services/api && DATABASE_URL="postgresql://epa:<pwd>@<proxy>:<port>/epa" \
  go run ./cmd/import-trails -massifs vosges -cache .import-cache-prod
```
Attendu : mêmes ordres de grandeur qu'en local. Vérifier ensuite
`curl https://api.enpleinair.koumalabs.org/v1/trails?limit=5` et le site web prod.
Note : cache séparé (`.import-cache-prod`) — les marqueurs « fait » du run
local ne doivent pas faire sauter les upserts du run prod.

- [ ] **Step 5 : run complet des six massifs contre la prod (nuit)**

```bash
cd services/api && caffeinate -i env DATABASE_URL="postgresql://epa:<pwd>@<proxy>:<port>/epa" \
  go run ./cmd/import-trails -cache .import-cache-prod 2>&1 | tee /tmp/import-france.log
```
`caffeinate -i` empêche la mise en veille macOS. En cas d'interruption :
relancer la même commande, la reprise saute tout ce qui est fait.
Au matin, vérifier le log final (`terminé : …`), la ligne `purgés` (les 8
sentiers pilotes doivent avoir été ré-importés, pas purgés — la trace
utilisateur du Hohneck intacte), et parcourir le site prod sur plusieurs
massifs.

- [ ] **Step 6 : consigner le résultat**

Noter dans le commit final (ou un message à l'utilisateur) : nombre de
sentiers importés par massif, rejetés, purgés, durée du run.

---

## Self-review (fait à la rédaction)

- **Couverture de la spec** : commande + flags (T9), tuiles Overpass avec cache (T5), barre de qualité complète — nom, longueur, stitching, vraisemblance, refs, description (T2, T8), altimétrie IGN par lots (T4), cache cours d'eau 0,25° (T6), POI WFS conservés (T9 via Enrich), upsert + traces utilisateurs intouchées + purge soft-delete conditionnelle (T7, T8), reprise par marqueurs (T8), estimation volumes/durée (T11), doc RAILWAY (T10), vérification en 3 temps (T11). Erreurs : backoff Overpass (T5), sentier sauté si altimétrie KO et protégé de la purge (T8), purge sautée si tuile en échec (T8), enrichissement best-effort (T9).
- **Placeholders** : aucun — tout le code est écrit dans les tâches.
- **Cohérence des types** : `Relations(ctx, key, BBox)` identique T5/T8 ; `Elevations(ctx, []seed.Point)` identique T4/T8 ; `UpsertTrail/PurgeMissing` identiques T7/T8/T9 ; `EnrichFunc(ctx, trailID, samples, dists, elevations)` identique T8/T9.
