// Package trails expose le catalogue de sentiers : recherche autour d'un
// point, fiche détaillée avec tracé, et sentiers sauvegardés par utilisateur.
package trails

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"enpleinair/api/internal/geocode"
)

var ErrNotFound = errors.New("sentier introuvable")

// osmSlugSuffix extrait l'identifiant OSM final d'un slug de catalogue
// (« lac-vert-6250300 » → 6250300).
var osmSlugSuffix = regexp.MustCompile(`^.+-(\d+)$`)

type Near struct {
	Lat float64
	Lng float64
}

type Summary struct {
	ID             string     `json:"id"`
	Slug           string     `json:"slug"`
	Name           string     `json:"name"`
	Ref            *string    `json:"ref,omitempty"`
	LengthM        int        `json:"lengthM"`
	AscentM        *int       `json:"ascentM,omitempty"`
	DurationEstMin *int       `json:"durationEstMin,omitempty"`
	EffortLevel    *int       `json:"effortLevel,omitempty"`
	DistanceM      *int       `json:"distanceM,omitempty"`
	SavedAt        *time.Time `json:"savedAt,omitempty"`
	// Visibilité : "public" (catalogue) ou "private" (trace importée non
	// publiée, visible de son seul propriétaire).
	Visibility string `json:"visibility"`
	// Point de départ du tracé — alimente les marqueurs de la carte.
	StartLat *float64 `json:"startLat,omitempty"`
	StartLng *float64 `json:"startLng,omitempty"`
	// Propriétaire de la trace (NULL pour le catalogue OSM/admin) — sert à
	// afficher les commandes du propriétaire (publication, suppression) et à
	// proposer signalement/masquage sur le contenu d'autrui.
	OwnerID *string `json:"ownerId,omitempty"`
	// IsLoop : départ et arrivée du tracé à moins de 500 m (colonne générée
	// `is_loop`, calculée sur la géométrie fusionnée).
	IsLoop bool `json:"isLoop"`
}

type Detail struct {
	Summary
	Description      string          `json:"description"`
	DescentM         *int            `json:"descentM,omitempty"`
	TechnicityLevel  *int            `json:"technicityLevel,omitempty"`
	RiskLevel        *int            `json:"riskLevel,omitempty"`
	GeometryGeoJSON  json.RawMessage `json:"geometry"`
	ElevationProfile [][2]float64    `json:"elevationProfile,omitempty"`
	// Statut de l'enrichissement amont (points d'eau BD TOPO IGN, bivouacs
	// OSM) : "pending" le temps du calcul en tâche de fond après un import,
	// puis "done" ou "failed".
	EnrichmentStatus string `json:"enrichmentStatus,omitempty"`
	// Indexable : la fiche est proposée aux moteurs de recherche (sitemap) ;
	// sinon le web la sert en noindex. Critère : indexableCondition.
	Indexable bool `json:"indexable"`
	// Commune et département du départ (contours de communes IGN) ; absents
	// tant que cmd/backfill-communes n'est pas passé, ou départ hors France.
	StartCommune     *string `json:"startCommune,omitempty"`
	StartDepartement *string `json:"startDepartement,omitempty"`
}

type PgStore struct {
	pool *pgxpool.Pool
}

func NewPgStore(pool *pgxpool.Pool) *PgStore { return &PgStore{pool: pool} }

const summaryColumns = `t.id, t.slug, t.name, t.ref, t.length_m, t.ascent_m,
	t.duration_est_min, t.effort_level,
	ST_Y(ST_StartPoint(ST_GeometryN(t.geom_simplified, 1))),
	ST_X(ST_StartPoint(ST_GeometryN(t.geom_simplified, 1))), t.visibility, t.owner_id,
	t.is_loop`

func scanSummary(row pgx.Rows, withDistance bool) (Summary, error) {
	var s Summary
	dest := []any{&s.ID, &s.Slug, &s.Name, &s.Ref, &s.LengthM, &s.AscentM,
		&s.DurationEstMin, &s.EffortLevel, &s.StartLat, &s.StartLng, &s.Visibility,
		&s.OwnerID, &s.IsLoop}
	if withDistance {
		dest = append(dest, &s.DistanceM)
	}
	err := row.Scan(dest...)
	return s, err
}

// blockedAuthorFilter exclut les sentiers dont l'auteur a été masqué par le
// lecteur, quand celui-ci peut être anonyme : NULLIF ramène la chaîne vide à
// NULL, et le NOT EXISTS reste vrai. Un sentier du catalogue (owner_id NULL)
// n'est jamais filtré. $%d reçoit l'identifiant du lecteur.
const blockedAuthorFilter = `AND NOT EXISTS (
		SELECT 1 FROM author_blocks ab
		WHERE ab.user_id = NULLIF($%d, '')::uuid AND ab.blocked_owner_id = t.owner_id)`

// blockedAuthorFilterAuthed : même filtre sur une route authentifiée, où le
// paramètre est déjà un uuid. Passer par NULLIF(…, '') y provoquerait une
// erreur de type — Postgres tenterait de convertir '' en uuid.
const blockedAuthorFilterAuthed = `AND NOT EXISTS (
		SELECT 1 FROM author_blocks ab
		WHERE ab.user_id = $%d AND ab.blocked_owner_id = t.owner_id)`

// Bornes du rayon de recherche : jamais toute la base même carte dézoomée
// en mode monde, jamais un rayon plus petit qu'un village.
const (
	radiusMinM = 1_000
	radiusMaxM = 100_000
)

// BBox est une emprise WGS84 pour le mode carte de List.
type BBox struct {
	MinLng, MinLat, MaxLng, MaxLat float64
}

// IntRange borne une dimension numérique du sentier (longueur en mètres,
// durée en minutes, dénivelé en mètres D+). Min/Max à 0 = sans borne sur ce
// côté. Une borne NULL en base (durée, dénivelé : colonnes nullable) est
// naturellement exclue dès qu'un filtre borné est actif sur cette
// dimension — une comparaison SQL avec NULL n'est ni vraie ni fausse.
type IntRange struct {
	Min, Max int
}

// dimensionFilter ajoute au WHERE les filtres dimensionnels (longueur,
// durée, dénivelé, boucle). Les 7 index (chacun réutilisé deux fois via la
// notation `%[n]d`) reçoivent dans l'ordre : lenMin, lenMax, durMin, durMax,
// ascMin, ascMax, loop. `loop` est un `*bool` nil ⇒ NULL côté pgx ⇒ filtre
// indifférent.
const dimensionFilter = `AND ($%[1]d = 0 OR t.length_m >= $%[1]d)
	  AND ($%[2]d = 0 OR t.length_m <= $%[2]d)
	  AND ($%[3]d = 0 OR t.duration_est_min >= $%[3]d)
	  AND ($%[4]d = 0 OR t.duration_est_min <= $%[4]d)
	  AND ($%[5]d = 0 OR t.ascent_m >= $%[5]d)
	  AND ($%[6]d = 0 OR t.ascent_m <= $%[6]d)
	  AND ($%[7]d::boolean IS NULL OR t.is_loop = $%[7]d)`

// bboxLimit plafonne le mode carte : assez pour peupler un viewport,
// assez peu pour borner le coût quel que soit le dézoom.
const bboxLimit = 250

// ListParams regroupe les critères de recherche du catalogue.
type ListParams struct {
	Near *Near
	// RadiusM borne la recherche autour de Near (mètres) ; 0 = sans borne.
	RadiusM int
	Q       string
	Efforts []int
	Limit   int
	Offset  int
	// ViewerID (vide = anonyme) sert à écarter les auteurs qu'il a masqués.
	ViewerID string
	// BBox : mode carte — remplace near/limit/offset (plafond bboxLimit,
	// tri par longueur décroissante, pas de pagination).
	BBox *BBox
	// Length/Duration/Ascent : filtres dimensionnels (0 = sans borne sur
	// chaque côté). Loop filtre sur `is_loop` ; nil = indifférent.
	Length   IntRange
	Duration IntRange
	Ascent   IntRange
	Loop     *bool
}

// normalize applique défauts et bornes. Appelée par le handler (qui a besoin
// du Limit effectif pour calculer nextOffset) et défensivement par List.
func (p ListParams) normalize() ListParams {
	if p.Limit <= 0 || p.Limit > 100 {
		p.Limit = 20
	}
	if p.Offset < 0 {
		p.Offset = 0
	}
	if p.RadiusM != 0 {
		p.RadiusM = min(max(p.RadiusM, radiusMinM), radiusMaxM)
	}
	return p
}

// List recherche des sentiers : triés par distance quand `Near` est fourni
// (borné à `RadiusM` si non nul), sinon par nom ; filtrés par nom (`Q`), par
// niveaux d'effort (`Efforts`, vide = tous) et par les filtres dimensionnels
// (`Length`/`Duration`/`Ascent`/`Loop`, voir dimensionFilter). Le tri est
// stable (`id` en départage) pour que la pagination par `Offset` ne saute ni
// ne double rien.
func (s *PgStore) List(ctx context.Context, p ListParams) ([]Summary, error) {
	p = p.normalize()
	var rows pgx.Rows
	var err error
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
			  `+fmt.Sprintf(dimensionFilter, 8, 9, 10, 11, 12, 13, 14)+`
			ORDER BY t.length_m DESC, t.id
			LIMIT `+strconv.Itoa(bboxLimit),
			p.Q, p.Efforts, b.MinLng, b.MinLat, b.MaxLng, b.MaxLat, p.ViewerID,
			p.Length.Min, p.Length.Max, p.Duration.Min, p.Duration.Max,
			p.Ascent.Min, p.Ascent.Max, p.Loop)
	} else if p.Near != nil {
		// Le filtre ST_DWithin en geography (mètres vrais) ne profite pas de
		// trails_geom_idx (geometry), mais le scan reste piloté par le KNN
		// indexé. Si le volume France l'exige un jour :
		// CREATE INDEX ... USING gist ((geom_simplified::geography)).
		rows, err = s.pool.Query(ctx, `
			SELECT `+summaryColumns+`,
				ST_Distance(t.geom_simplified::geography,
					ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography)::int AS distance_m
			FROM trails t
			WHERE t.visibility = 'public' AND t.deleted_at IS NULL
			  AND ($3 = '' OR t.name ILIKE '%' || $3 || '%')
			  AND (COALESCE(cardinality($4::int[]), 0) = 0 OR t.effort_level = ANY($4::int[]))
			  AND ($5 = 0 OR ST_DWithin(t.geom_simplified::geography,
					ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $5))
			  `+fmt.Sprintf(blockedAuthorFilter, 8)+`
			  `+fmt.Sprintf(dimensionFilter, 9, 10, 11, 12, 13, 14, 15)+`
			ORDER BY t.geom_simplified <-> ST_SetSRID(ST_MakePoint($1, $2), 4326), t.id
			LIMIT $6 OFFSET $7`,
			p.Near.Lng, p.Near.Lat, p.Q, p.Efforts, p.RadiusM, p.Limit, p.Offset,
			p.ViewerID, p.Length.Min, p.Length.Max, p.Duration.Min, p.Duration.Max,
			p.Ascent.Min, p.Ascent.Max, p.Loop)
	} else {
		rows, err = s.pool.Query(ctx, `
			SELECT `+summaryColumns+`
			FROM trails t
			WHERE t.visibility = 'public' AND t.deleted_at IS NULL
			  AND ($1 = '' OR t.name ILIKE '%' || $1 || '%')
			  AND (COALESCE(cardinality($2::int[]), 0) = 0 OR t.effort_level = ANY($2::int[]))
			  `+fmt.Sprintf(blockedAuthorFilter, 5)+`
			  `+fmt.Sprintf(dimensionFilter, 6, 7, 8, 9, 10, 11, 12)+`
			ORDER BY t.name, t.id
			LIMIT $3 OFFSET $4`,
			p.Q, p.Efforts, p.Limit, p.Offset, p.ViewerID,
			p.Length.Min, p.Length.Max, p.Duration.Min, p.Duration.Max,
			p.Ascent.Min, p.Ascent.Max, p.Loop)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []Summary{}
	for rows.Next() {
		item, err := scanSummary(rows, p.Near != nil)
		if err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

// GetBySlug renvoie le détail d'un sentier visible par viewerID (chaîne vide =
// anonyme). Un sentier privé consulté par un tiers (ou anonyme) est
// indiscernable d'un inexistant : ErrNotFound.
func (s *PgStore) GetBySlug(ctx context.Context, slug, viewerID string) (Detail, error) {
	var d Detail
	var geo, profile []byte
	var deptCode *string
	// Slug périmé (nom changé dans OSM, lien ancien) : l'identifiant OSM final
	// retrouve la fiche, renvoyée avec son slug canonique (le web redirige).
	var osmID *int64
	if m := osmSlugSuffix.FindStringSubmatch(slug); m != nil {
		if v, err := strconv.ParseInt(m[1], 10, 64); err == nil {
			osmID = &v
		}
	}
	err := s.pool.QueryRow(ctx, `
		SELECT t.id, t.slug, t.name, t.ref, t.length_m, t.ascent_m,
			t.duration_est_min, t.effort_level, t.visibility, t.owner_id, t.is_loop,
			t.description, t.descent_m, t.technicity_level, t.risk_level,
			ST_AsGeoJSON(t.geom), t.elevation_profile, t.enrichment_status,
			`+indexableCondition+`, t.start_commune, t.start_departement_code
		FROM trails t
		WHERE (t.slug = $1 OR t.osm_relation_id = $3) AND t.deleted_at IS NULL
		  AND (t.visibility = 'public' OR t.owner_id = NULLIF($2, '')::uuid)
		  `+fmt.Sprintf(blockedAuthorFilter, 2)+`
		ORDER BY t.slug = $1 DESC
		LIMIT 1`,
		slug, viewerID, osmID,
	).Scan(&d.ID, &d.Slug, &d.Name, &d.Ref, &d.LengthM, &d.AscentM,
		&d.DurationEstMin, &d.EffortLevel, &d.Visibility, &d.OwnerID, &d.IsLoop,
		&d.Description, &d.DescentM, &d.TechnicityLevel, &d.RiskLevel,
		&geo, &profile, &d.EnrichmentStatus, &d.Indexable, &d.StartCommune, &deptCode)
	if errors.Is(err, pgx.ErrNoRows) {
		return Detail{}, ErrNotFound
	}
	if err != nil {
		return Detail{}, err
	}
	d.GeometryGeoJSON = geo
	if deptCode != nil {
		if name := geocode.DepartementName(*deptCode); name != "" {
			d.StartDepartement = &name
		}
	}
	if len(profile) > 0 {
		if err := json.Unmarshal(profile, &d.ElevationProfile); err != nil {
			return Detail{}, err
		}
	}
	return d, nil
}

// Save ajoute un sentier aux sauvegardés (idempotent). Un sentier privé ne peut
// être sauvegardé que par son propriétaire ; sinon ErrNotFound.
func (s *PgStore) Save(ctx context.Context, userID, trailID string) error {
	tag, err := s.pool.Exec(ctx, `
		INSERT INTO saved_trails (user_id, trail_id)
		SELECT $1, id FROM trails
		WHERE id = $2 AND deleted_at IS NULL
		  AND (visibility = 'public' OR owner_id = $1)
		ON CONFLICT (user_id, trail_id) DO NOTHING`,
		userID, trailID)
	if isInvalidUUID(err) {
		// Un trailID malformé n'est pas une erreur interne : ressource introuvable.
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		// Soit déjà sauvegardé (ok), soit sentier inexistant/inaccessible.
		var exists bool
		if err := s.pool.QueryRow(ctx, `
			SELECT EXISTS (SELECT 1 FROM trails
				WHERE id = $1 AND deleted_at IS NULL
				  AND (visibility = 'public' OR owner_id = $2))`,
			trailID, userID,
		).Scan(&exists); err != nil {
			return err
		}
		if !exists {
			return ErrNotFound
		}
	}
	return nil
}

func (s *PgStore) Unsave(ctx context.Context, userID, trailID string) error {
	_, err := s.pool.Exec(ctx,
		`DELETE FROM saved_trails WHERE user_id = $1 AND trail_id = $2`,
		userID, trailID)
	if isInvalidUUID(err) {
		// Un trailID malformé n'est pas une erreur interne : ressource introuvable.
		return ErrNotFound
	}
	return err
}

// savedTrailsMax borne la liste des sauvegardés (durcissement : pas de
// pagination UI, mais jamais une réponse non bornée).
const savedTrailsMax = 200

// ListSaved renvoie les sauvegardés de userID. La garde de visibilité est
// rejouée à chaque lecture : une trace repassée en privé par un tiers après
// avoir été sauvegardée ne doit plus apparaître (seul son propriétaire la voit).
func (s *PgStore) ListSaved(ctx context.Context, userID string) ([]Summary, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT `+summaryColumns+`, st.saved_at
		FROM saved_trails st JOIN trails t ON t.id = st.trail_id
		WHERE st.user_id = $1 AND t.deleted_at IS NULL
		  AND (t.visibility = 'public' OR t.owner_id = $1)
		  `+fmt.Sprintf(blockedAuthorFilterAuthed, 1)+`
		ORDER BY st.saved_at DESC, t.id
		LIMIT `+strconv.Itoa(savedTrailsMax),
		userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []Summary{}
	for rows.Next() {
		var s Summary
		if err := rows.Scan(&s.ID, &s.Slug, &s.Name, &s.Ref, &s.LengthM,
			&s.AscentM, &s.DurationEstMin, &s.EffortLevel,
			&s.StartLat, &s.StartLng, &s.Visibility, &s.OwnerID, &s.IsLoop, &s.SavedAt); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

// SetStartCommune enregistre la commune de départ d'un sentier (backfill).
func (s *PgStore) SetStartCommune(ctx context.Context, trailID, commune, departementCode string) error {
	_, err := s.pool.Exec(ctx, `
		UPDATE trails SET start_commune = $2, start_departement_code = NULLIF($3, '')
		WHERE id = $1`, trailID, commune, departementCode)
	return err
}
