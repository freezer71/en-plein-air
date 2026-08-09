package httpserver

import (
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

// requestLogger remplace middleware.Logger de chi, dont le formateur écrit
// r.RequestURI — donc la query string complète — suivie de l'IP du client.
// Or nos query strings portent des données personnelles :
//   - /v1/trails?near=45.923712,6.869433  → la position GPS de l'utilisateur ;
//   - /v1/weather?lat=&lng=               → idem ;
//   - /v1/geocode?q=                      → le texte qu'il vient de taper ;
//   - /v1/trails?bbox=                    → l'emprise de sa carte.
//
// Les journaux d'exploitation (Railway) n'ont aucun besoin de les conserver, et
// les y garder ferait de ces données une collecte au sens d'Apple comme du
// RGPD. Ce formateur écrit du slog JSON en français, comme le reste de l'API,
// et ne journalise QUE : méthode, motif de route, statut, durée, taille de la
// réponse et identifiant de requête. Ni query string, ni IP.
//
// middleware.RealIP reste en place en amont : l'IP réelle sert toujours au HMAC
// qui anonymise les signalements envoyés sans compte (internal/trails/reports.go
// la lit dans r.RemoteAddr). Elle transite, elle n'est simplement plus écrite.
func requestLogger() func(http.Handler) http.Handler {
	return middleware.RequestLogger(logFormatter{})
}

type logFormatter struct{}

func (logFormatter) NewLogEntry(r *http.Request) middleware.LogEntry {
	return &logEntry{req: r, requestID: middleware.GetReqID(r.Context())}
}

type logEntry struct {
	req       *http.Request
	requestID string
}

// chemin renvoie le motif de route résolu par chi (« /v1/trails/{slug} »)
// plutôt que l'URL réelle : ni query string, ni slug, ni uuid dans les
// journaux, tout en gardant la seule information utile à l'exploitation —
// quelle route a été appelée. chi ne rend le RouteContext au pool qu'après le
// retour de la chaîne de middlewares, donc après ce Write différé. Une requête
// qui n'a matché aucune route n'a pas de motif : on retombe alors sur le chemin
// brut (URL.Path exclut la query), qui par construction ne désigne aucune
// ressource existante.
func (e *logEntry) chemin() string {
	if rc := chi.RouteContext(e.req.Context()); rc != nil {
		if motif := rc.RoutePattern(); motif != "" {
			return motif
		}
	}
	return e.req.URL.Path
}

func (e *logEntry) Write(statut, octets int, _ http.Header, duree time.Duration, _ any) {
	chemin := e.chemin()
	// Le healthcheck Railway tape /health en continu : le journaliser en succès
	// noierait tout le reste.
	if chemin == "/health" && statut < 400 {
		return
	}

	niveau := slog.LevelInfo
	switch {
	case statut >= 500:
		niveau = slog.LevelError
	case statut >= 400:
		niveau = slog.LevelWarn
	}
	slog.LogAttrs(e.req.Context(), niveau, "requête HTTP",
		slog.String("methode", e.req.Method),
		slog.String("chemin", chemin),
		slog.Int("statut", statut),
		slog.Int64("duree_ms", duree.Milliseconds()),
		slog.Int("octets", octets),
		slog.String("request_id", e.requestID),
	)
}

// Panic est appelée par middleware.Recoverer quand une entrée de log est
// présente en contexte. Sans elle, Recoverer imprimerait une pile colorisée sur
// stderr, hors du format JSON du reste des logs.
func (e *logEntry) Panic(v any, pile []byte) {
	slog.Error("panique dans un handler",
		"methode", e.req.Method,
		"chemin", e.chemin(),
		"panique", fmt.Sprint(v),
		"pile", string(pile),
		"request_id", e.requestID,
	)
}
