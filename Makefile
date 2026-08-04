# Raccourcis de développement local.
# La DATABASE_URL par défaut cible la base du docker-compose.yml ;
# surchargez-la pour pointer ailleurs (ex. Supabase de staging).

DATABASE_URL ?= postgres://epa:epa@localhost:54322/epa
GOOSE = cd services/api && go tool goose -dir migrations postgres "$(DATABASE_URL)"

TEST_DATABASE_URL ?= postgres://epa:epa@localhost:54322/epa_test

.PHONY: db-up db-down db-reset migrate migrate-down migrate-status api psql test-integration seed backfill seed-full import-zones

db-up: ## Démarrer la base PostGIS locale
	docker compose up -d db --wait

db-down: ## Arrêter la base (les données persistent dans le volume)
	docker compose down

db-reset: ## Détruire la base locale (volume compris) et la recréer migrée
	docker compose down -v
	docker compose up -d db --wait
	$(MAKE) migrate

migrate: ## Appliquer les migrations goose
	$(GOOSE) up

migrate-down: ## Annuler la dernière migration
	$(GOOSE) down

migrate-status: ## État des migrations
	$(GOOSE) status

api: ## Lancer l'API Go branchée sur la base locale
	cd services/api && DATABASE_URL="$(DATABASE_URL)" PORT=8781 go run ./cmd/api

seed: ## Importer le catalogue pilote OSM (géométrie + altimétrie)
	cd services/api && DATABASE_URL="$(DATABASE_URL)" go run ./cmd/seed

backfill: ## Recalculer bivouacs (Overpass) + POI eau/camp (BD TOPO IGN) du catalogue
	cd services/api && DATABASE_URL="$(DATABASE_URL)" go run ./cmd/backfill-spots

seed-full: ## Catalogue complet en une commande : seed puis enrichissement
	$(MAKE) seed
	$(MAKE) backfill

import-zones: ## Importer les zones réglementaires bivouac (WFS Géoplateforme/INPN) — prérequis de déploiement, au même titre que seed
	cd services/api && DATABASE_URL="$(DATABASE_URL)" go run ./cmd/import-zones

psql: ## Ouvrir un shell SQL dans la base locale
	docker compose exec db psql -U epa -d epa

test-integration: ## Tests Go, intégration incluse (crée la base epa_test si besoin)
	docker compose exec -T db psql -U epa -d epa -tc "SELECT 1 FROM pg_database WHERE datname='epa_test'" | grep -q 1 \
		|| docker compose exec -T db psql -U epa -d epa -c "CREATE DATABASE epa_test"
	# -p 1 : les packages auth, trails et zones partagent epa_test (TRUNCATE croisés)
	cd services/api && TEST_DATABASE_URL="$(TEST_DATABASE_URL)" go test -p 1 ./...
