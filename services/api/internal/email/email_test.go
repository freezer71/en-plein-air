package email

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestLogSenderNeverErrors(t *testing.T) {
	err := LogSender{}.Send(context.Background(), Message{
		To: "marie@example.org", Subject: "Code", Text: "123456",
	})
	if err != nil {
		t.Fatalf("LogSender ne doit jamais échouer : %v", err)
	}
}

func TestResendSendPostsToEmailsEndpoint(t *testing.T) {
	var gotAuth, gotPath, gotMethod string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuth = r.Header.Get("Authorization")
		gotPath = r.URL.Path
		gotMethod = r.Method
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"email-123"}`))
	}))
	defer srv.Close()

	s := NewResend("re_test_key", "En Plein Air <verification@example.org>", srv.URL)
	err := s.Send(context.Background(), Message{
		To: "marie@example.org", Subject: "Votre code", HTML: "<b>123456</b>", Text: "123456",
	})
	if err != nil {
		t.Fatalf("Send : %v", err)
	}
	if gotMethod != http.MethodPost || gotPath != "/emails" {
		t.Fatalf("requête = %s %s, attendu POST /emails", gotMethod, gotPath)
	}
	if !strings.Contains(gotAuth, "re_test_key") {
		t.Fatalf("Authorization = %q, doit contenir la clé API", gotAuth)
	}
}
