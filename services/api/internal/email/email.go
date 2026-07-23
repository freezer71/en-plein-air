// Package email envoie les emails transactionnels de l'API (vérification de
// compte…). Le fournisseur (Resend) est masqué derrière l'interface Sender,
// ce qui permet d'injecter un fake en test et un LogSender en dev.
package email

import (
	"context"
	"fmt"
	"log/slog"
	"net/url"

	"github.com/resend/resend-go/v3"
)

// Message est un email transactionnel à envoyer.
type Message struct {
	To      string
	Subject string
	HTML    string
	Text    string
}

// Sender envoie des emails transactionnels.
type Sender interface {
	Send(ctx context.Context, msg Message) error
}

// Resend envoie les emails via l'API Resend (SDK officiel resend-go/v3).
type Resend struct {
	client *resend.Client
	from   string
}

// NewResend construit un Sender Resend. from est l'adresse expéditrice (doit
// appartenir à un domaine vérifié dans Resend). baseURL surcharge l'endpoint
// (tests) ; vide = endpoint par défaut du SDK (https://api.resend.com).
func NewResend(apiKey, from, baseURL string) *Resend {
	client := resend.NewClient(apiKey)
	if baseURL != "" {
		if u, err := url.Parse(baseURL); err == nil {
			client.BaseURL = u
		}
	}
	return &Resend{client: client, from: from}
}

// Send envoie le message via Resend, en respectant l'annulation du contexte.
func (r *Resend) Send(ctx context.Context, msg Message) error {
	_, err := r.client.Emails.SendWithContext(ctx, &resend.SendEmailRequest{
		From:    r.from,
		To:      []string{msg.To},
		Subject: msg.Subject,
		Html:    msg.HTML,
		Text:    msg.Text,
	})
	if err != nil {
		return fmt.Errorf("envoi de l'email via Resend : %w", err)
	}
	return nil
}

// LogSender journalise l'email au lieu de l'envoyer. Utilisé en dev (sans clé
// Resend configurée) : le contenu — dont le code de vérification — apparaît
// dans les logs de l'API, ce qui permet la vérification locale et les flows
// Maestro sans envoi réel.
type LogSender struct{}

// Send journalise le message et retourne toujours nil.
func (LogSender) Send(_ context.Context, msg Message) error {
	slog.Info("email non envoyé (LogSender de dev)",
		"to", msg.To, "subject", msg.Subject, "text", msg.Text)
	return nil
}
