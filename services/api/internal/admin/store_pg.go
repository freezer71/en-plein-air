package admin

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	// ErrNotFound : compte inexistant (ou identifiant malformé, traité comme
	// une ressource introuvable et non comme une panne).
	ErrNotFound = errors.New("compte introuvable")
	// ErrLastAdmin : garde de dernier recours, il doit rester un admin.
	ErrLastAdmin = errors.New("dernier administrateur")
)

type PgStore struct {
	pool *pgxpool.Pool
}

func NewPgStore(pool *pgxpool.Pool) *PgStore {
	return &PgStore{pool: pool}
}

// --- Tableau de bord ---

type TrailStats struct {
	Catalogue        int `json:"catalogue"`
	UserPublished    int `json:"userPublished"`
	UserPrivate      int `json:"userPrivate"`
	EnrichmentFailed int `json:"enrichmentFailed"`
}

type UserStats struct {
	Total      int `json:"total"`
	Verified   int `json:"verified"`
	Admins     int `json:"admins"`
	Signups30d int `json:"signups30d"`
}

type ReportStats struct {
	Open int `json:"open"`
}

type TripStats struct {
	Total int `json:"total"`
}

type Stats struct {
	Trails      TrailStats  `json:"trails"`
	Users       UserStats   `json:"users"`
	Reports     ReportStats `json:"reports"`
	Trips       TripStats   `json:"trips"`
	GeneratedAt time.Time   `json:"generatedAt"`
}

// Stats calcule les chiffres du tableau de bord.
//
// Le reste de l'API bannit les COUNT globaux : ils coûteraient un balayage à
// chaque page de catalogue, pour une information que personne ne regarde. Ici
// c'est l'inverse — le compte *est* la donnée demandée, l'endpoint est réservé
// aux administrateurs et n'est appelé qu'au chargement du tableau de bord. On
// le garde honnête en le ramenant à un agrégat par table dans une seule
// requête. Si le catalogue changeait d'ordre de grandeur, la réponse serait un
// cache mémoire à TTL court sur le modèle d'internal/weather, pas un index :
// aucun index n'accélère un agrégat sans prédicat.
func (s *PgStore) Stats(ctx context.Context) (Stats, error) {
	var st Stats
	err := s.pool.QueryRow(ctx, `
		WITH t AS (
			SELECT count(*) FILTER (WHERE owner_id IS NULL) AS catalogue,
			       count(*) FILTER (WHERE owner_id IS NOT NULL
			                          AND visibility = 'public') AS user_published,
			       count(*) FILTER (WHERE owner_id IS NOT NULL
			                          AND visibility = 'private') AS user_private,
			       count(*) FILTER (WHERE enrichment_status = 'failed') AS enrichment_failed
			FROM trails WHERE deleted_at IS NULL
		), u AS (
			SELECT count(*) AS total,
			       count(*) FILTER (WHERE email_verified) AS verified,
			       count(*) FILTER (WHERE role = 'admin') AS admins,
			       count(*) FILTER (WHERE created_at >= now() - interval '30 days') AS signups_30d
			FROM users WHERE deleted_at IS NULL
		), r AS (
			SELECT count(*) AS open FROM trail_reports WHERE status = 'open'
		), p AS (
			SELECT count(*) AS total FROM trips
		)
		SELECT t.catalogue, t.user_published, t.user_private, t.enrichment_failed,
		       u.total, u.verified, u.admins, u.signups_30d,
		       r.open, p.total, now()
		FROM t, u, r, p`,
	).Scan(
		&st.Trails.Catalogue, &st.Trails.UserPublished, &st.Trails.UserPrivate,
		&st.Trails.EnrichmentFailed,
		&st.Users.Total, &st.Users.Verified, &st.Users.Admins, &st.Users.Signups30d,
		&st.Reports.Open, &st.Trips.Total, &st.GeneratedAt,
	)
	if err != nil {
		return Stats{}, err
	}
	return st, nil
}

// --- Comptes ---

type User struct {
	ID                   string    `json:"id"`
	Email                string    `json:"email"`
	DisplayName          string    `json:"displayName"`
	Role                 string    `json:"role"`
	EmailVerified        bool      `json:"emailVerified"`
	CreatedAt            time.Time `json:"createdAt"`
	TrailsCount          int       `json:"trailsCount"`
	PublishedTrailsCount int       `json:"publishedTrailsCount"`
	TripsCount           int       `json:"tripsCount"`
	ReportsCount         int       `json:"reportsCount"`
}

type UserDetail struct {
	User
	HasPassword      bool     `json:"hasPassword"`
	OauthProviders   []string `json:"oauthProviders"`
	SavedTrailsCount int      `json:"savedTrailsCount"`
}

// ListUsers pagine les comptes du plus récemment inscrit au plus ancien, avec
// une recherche par sous-chaîne sur l'email et le nom d'affichage.
//
// La page est isolée dans une CTE MATERIALIZED : les compteurs ne sont
// calculés que pour les comptes réellement renvoyés. Sans le mot-clé, le
// planificateur est libre d'inliner la CTE et d'agréger sur toute la table.
//
// Les signalements émis se comptent par reporter_key ('u:<uuid>' pour un
// compte connecté, cf. trails.reporterKey) : c'est la colonne indexée, et elle
// reste renseignée même après détachement de reporter_id.
func (s *PgStore) ListUsers(ctx context.Context, q string, limit, offset int) ([]User, error) {
	rows, err := s.pool.Query(ctx, `
		WITH page AS MATERIALIZED (
			SELECT u.id, u.email, u.display_name, u.role, u.email_verified, u.created_at
			FROM users u
			WHERE u.deleted_at IS NULL
			  AND ($1 = '' OR u.email ILIKE '%' || $1 || '%'
			               OR u.display_name ILIKE '%' || $1 || '%')
			ORDER BY u.created_at DESC, u.id
			LIMIT $2 OFFSET $3
		)
		SELECT p.id, p.email, p.display_name, p.role, p.email_verified, p.created_at,
		       COALESCE(t.total, 0), COALESCE(t.publiees, 0),
		       COALESCE(v.total, 0), COALESCE(s.total, 0)
		FROM page p
		LEFT JOIN (
			SELECT owner_id, count(*) AS total,
			       count(*) FILTER (WHERE visibility = 'public') AS publiees
			FROM trails
			WHERE deleted_at IS NULL AND owner_id IN (SELECT id FROM page)
			GROUP BY owner_id
		) t ON t.owner_id = p.id
		LEFT JOIN (
			SELECT user_id, count(*) AS total FROM trips
			WHERE user_id IN (SELECT id FROM page)
			GROUP BY user_id
		) v ON v.user_id = p.id
		LEFT JOIN (
			SELECT reporter_key, count(*) AS total FROM trail_reports
			WHERE reporter_key IN (SELECT 'u:' || id::text FROM page)
			GROUP BY reporter_key
		) s ON s.reporter_key = 'u:' || p.id::text
		ORDER BY p.created_at DESC, p.id`,
		q, limit, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []User{}
	for rows.Next() {
		var u User
		if err := rows.Scan(&u.ID, &u.Email, &u.DisplayName, &u.Role,
			&u.EmailVerified, &u.CreatedAt, &u.TrailsCount,
			&u.PublishedTrailsCount, &u.TripsCount, &u.ReportsCount); err != nil {
			return nil, err
		}
		out = append(out, u)
	}
	return out, rows.Err()
}

func (s *PgStore) GetUser(ctx context.Context, id string) (UserDetail, error) {
	var d UserDetail
	err := s.pool.QueryRow(ctx, `
		SELECT u.id, u.email, u.display_name, u.role, u.email_verified, u.created_at,
		       (SELECT count(*) FROM trails t
		         WHERE t.owner_id = u.id AND t.deleted_at IS NULL),
		       (SELECT count(*) FROM trails t
		         WHERE t.owner_id = u.id AND t.deleted_at IS NULL
		           AND t.visibility = 'public'),
		       (SELECT count(*) FROM trips p WHERE p.user_id = u.id),
		       (SELECT count(*) FROM trail_reports r
		         WHERE r.reporter_key = 'u:' || u.id::text),
		       (c.user_id IS NOT NULL),
		       COALESCE((SELECT array_agg(o.provider ORDER BY o.provider)
		                   FROM oauth_identities o WHERE o.user_id = u.id), '{}'),
		       (SELECT count(*) FROM saved_trails sv WHERE sv.user_id = u.id)
		FROM users u LEFT JOIN credentials c ON c.user_id = u.id
		WHERE u.id = $1 AND u.deleted_at IS NULL`,
		id,
	).Scan(&d.ID, &d.Email, &d.DisplayName, &d.Role, &d.EmailVerified, &d.CreatedAt,
		&d.TrailsCount, &d.PublishedTrailsCount, &d.TripsCount, &d.ReportsCount,
		&d.HasPassword, &d.OauthProviders, &d.SavedTrailsCount)
	if errors.Is(err, pgx.ErrNoRows) {
		return UserDetail{}, ErrNotFound
	}
	if err != nil {
		return UserDetail{}, err
	}
	return d, nil
}

// SetRole promeut ou rétrograde un compte. Idempotent si le rôle ne change pas.
//
// La transaction verrouille l'ensemble des administrateurs avant de compter :
// sans cela, deux rétrogradations concurrentes (A retire le rôle de B pendant
// que B retire celui de A) pourraient chacune constater « il reste un autre
// administrateur » et vider la table. L'ensemble tient sur quelques lignes et
// l'ordre par id donne un ordre de verrouillage stable, donc pas d'interblocage.
func (s *PgStore) SetRole(ctx context.Context, id, role string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	rows, err := tx.Query(ctx,
		`SELECT id FROM users WHERE role = 'admin' AND deleted_at IS NULL ORDER BY id FOR UPDATE`)
	if err != nil {
		return err
	}
	admins := 0
	for rows.Next() {
		admins++
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}

	var current string
	err = tx.QueryRow(ctx,
		`SELECT role FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`, id,
	).Scan(&current)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if current == role {
		return tx.Commit(ctx)
	}
	if role == "user" && current == "admin" && admins <= 1 {
		return ErrLastAdmin
	}

	if _, err := tx.Exec(ctx, `UPDATE users SET role = $2 WHERE id = $1`, id, role); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
