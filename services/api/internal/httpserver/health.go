package httpserver

import (
	"context"
	"encoding/json"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"enpleinair/api/internal/config"
)

type healthResponse struct {
	Status string `json:"status"`
	Env    string `json:"env"`
	// DB vaut "ok", "down" ou "not_configured".
	DB string `json:"db"`
}

func handleHealth(cfg config.Config, pool *pgxpool.Pool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		resp := healthResponse{Status: "ok", Env: cfg.Env, DB: "not_configured"}
		code := http.StatusOK

		if pool != nil {
			ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
			defer cancel()
			if err := pool.Ping(ctx); err != nil {
				resp.Status = "degraded"
				resp.DB = "down"
				code = http.StatusServiceUnavailable
			} else {
				resp.DB = "ok"
			}
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(code)
		_ = json.NewEncoder(w).Encode(resp)
	}
}
