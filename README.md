# En Plein Air

Application de randonnée et de bivouac (France d'abord) : catalogue de sentiers
issus d'OpenStreetMap, guidage GPS hors ligne par suivi de tracé, météo de
montagne corrigée d'altitude, spots et réglementation de bivouac, fonctions de
sécurité (partage d'itinéraire, suivi temps réel, alerte de non-retour).

## Structure

| Dossier | Rôle |
|---|---|
| `apps/mobile` | Application iOS/Android — Expo (React Native), dev builds EAS |
| `apps/web` | Site vitrine + catalogue SEO + page de suivi — Next.js (Vercel) |
| `services/api` | Backend Go : API REST, websockets temps réel, jobs (River) |
| `packages/core` | Logique embarquée pure TS : guidage, planification, checklists |
| `packages/api-client` | Client TS généré depuis `services/api/openapi.yaml` |
| `packages/i18n` | Textes (FR en V1, structuré i18n) |
| `tooling/osm-pipeline` | Import OSM France + MNT + difficulté (Docker) |
| `deploy` | Docker Compose (VPS) : api + Caddy |

La base de données est un Postgres+PostGIS managé (Supabase, région UE) ; le
backend Go en est le seul client.

## Démarrage

```bash
pnpm install          # workspace TS (apps + packages)
pnpm test             # tests TS (Vitest)
pnpm typecheck        # typecheck de tout le workspace

# Environnement local (Docker requis)
make db-up            # Postgres+PostGIS local (port 54322)
make migrate          # migrations goose
make api              # API Go sur http://localhost:8781 (health : /health)

# Autres raccourcis
make psql             # shell SQL dans la base locale
make db-reset         # base détruite puis recréée migrée
cd services/api && go test ./...   # tests Go

# API conteneurisée (image de prod, optionnel)
docker compose --profile api up --build
```

La configuration locale par défaut est dans `.env.example` (à copier en
`.env` si besoin).

## Données

Sentiers dérivés d'OpenStreetMap — © les contributeurs OpenStreetMap, licence
ODbL. Altimétrie RGE ALTI © IGN (Licence Ouverte). Météo : Open-Meteo
(modèles Météo-France AROME).
