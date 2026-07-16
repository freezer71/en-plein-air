package httpserver

import (
	"net/http"
	"strings"
)

// corsMiddleware autorise les origines web configurées (le site Next.js).
// En dev, toute origine http://localhost:* est acceptée ; en prod, la liste
// vient de EPA_CORS_ORIGINS.
func corsMiddleware(allowedOrigins []string, dev bool) func(http.Handler) http.Handler {
	allowed := func(origin string) bool {
		if origin == "" {
			return false
		}
		if dev && strings.HasPrefix(origin, "http://localhost:") {
			return true
		}
		for _, candidate := range allowedOrigins {
			if origin == candidate {
				return true
			}
		}
		return false
	}

	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			// Toujours signaler que la réponse dépend de l'origine, autorisée
			// ou non, pour ne pas empoisonner les caches partagés.
			w.Header().Set("Vary", "Origin")
			origin := r.Header.Get("Origin")
			if allowed(origin) {
				h := w.Header()
				h.Set("Access-Control-Allow-Origin", origin)
				h.Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
				h.Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
				h.Set("Access-Control-Max-Age", "86400")
			}
			if r.Method == http.MethodOptions && r.Header.Get("Access-Control-Request-Method") != "" {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
