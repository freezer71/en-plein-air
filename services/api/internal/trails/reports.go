package trails

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net"
	"net/http"

	"github.com/go-chi/chi/v5"

	"enpleinair/api/internal/auth"
)

// ErrTooManyReports : l'émetteur a dépassé sa fenêtre de signalements.
var ErrTooManyReports = errors.New("trop de signalements")

const (
	// Corps volontairement minuscule : un signalement, c'est un motif et
	// quelques phrases.
	reportBodyMax     = 16 << 10
	reportCommentMax  = 500
	reportWindowHours = 1
	// Au-delà, c'est du spam : 5 signalements par heure et par émetteur suffisent
	// largement à un utilisateur de bonne foi.
	maxReportsPerWindow = 5
)

// reportReasons : motifs acceptés, alignés sur le CHECK de la migration 0011 et
// sur les libellés proposés dans l'app.
var reportReasons = map[string]bool{
	"contenu_inapproprie": true,
	"danger":              true,
	"droits":              true,
	"spam":                true,
	"autre":               true,
}

// report enregistre le signalement d'un sentier public. Accessible sans compte :
// le catalogue se consulte sans compte, exiger une inscription pour signaler
// reviendrait à ne pas offrir de signalement du tout.
//
// La réponse est volontairement neutre (202) même sur doublon : l'émetteur n'a
// pas à savoir ce que la modération a déjà reçu.
func (h *Handler) report(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, reportBodyMax)
	var req struct {
		Reason  string `json:"reason"`
		Comment string `json:"comment"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "malformed_json", "corps JSON invalide")
		return
	}
	if !reportReasons[req.Reason] {
		writeError(w, http.StatusBadRequest, "invalid_reason", "motif de signalement inconnu")
		return
	}
	if len([]rune(req.Comment)) > reportCommentMax {
		writeError(w, http.StatusBadRequest, "invalid_comment",
			"commentaire trop long (500 caractères maximum)")
		return
	}

	reporterID, _ := auth.UserIDFromContext(r.Context())
	err := h.store.CreateReport(r.Context(), chi.URLParam(r, "slug"), reporterID,
		h.reporterKey(r, reporterID), req.Reason, req.Comment)
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "sentier introuvable")
		return
	}
	if errors.Is(err, ErrTooManyReports) {
		writeError(w, http.StatusTooManyRequests, "too_many_reports",
			"trop de signalements envoyés, réessayez plus tard")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]string{"status": "ok"})
}

// reporterKey identifie l'émetteur pour la déduplication et l'anti-spam, sans
// jamais stocker d'IP en clair : un connecté est identifié par son id, un
// anonyme par un HMAC de son IP (clé = secret du serveur, donc non rejouable
// hors de l'application).
func (h *Handler) reporterKey(r *http.Request, userID string) string {
	if userID != "" {
		return "u:" + userID
	}
	mac := hmac.New(sha256.New, []byte(h.reportSalt))
	mac.Write([]byte(clientIP(r)))
	return "ip:" + hex.EncodeToString(mac.Sum(nil))
}

// clientIP : middleware.RealIP a déjà résolu X-Forwarded-For en amont (Caddy /
// Railway), RemoteAddr porte donc l'IP réelle du client. Le port, lui, change à
// chaque connexion : le garder rendrait la déduplication inopérante.
func clientIP(r *http.Request) string {
	if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		return host
	}
	return r.RemoteAddr
}
