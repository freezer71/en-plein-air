// Package migrations embarque les fichiers SQL goose dans le binaire, afin que
// cmd/migrate puisse les appliquer sans le dossier ni la CLI goose (image
// distroless/alpine minimale). Le Makefile continue d'utiliser goose en CLI
// (`go tool goose -dir migrations`), qui ignore ce fichier .go.
package migrations

import "embed"

// FS contient les migrations SQL (0001_init.sql, …) à la racine du système de
// fichiers embarqué. cmd/migrate les applique via goose.SetBaseFS(FS).
//
//go:embed *.sql
var FS embed.FS
