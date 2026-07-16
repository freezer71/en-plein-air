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
| `services/api` | Backend Go monolithe : API REST, auth maison (JWT + refresh), proxys météo/géocodage |
| `packages/core` | Logique embarquée pure TS : guidage, planification, checklists |
| `packages/api-client` | Client TS généré depuis `services/api/openapi.yaml` |
| `packages/i18n` | Textes (FR en V1, structuré i18n) |
| `tooling/osm-pipeline` | Import OSM France + MNT + difficulté (Docker) |
| `deploy` | Cibles de déploiement : Railway (`railway.toml`, `RAILWAY.md`) + VPS/Caddy alternatif (`docker-compose.yml`) |

Le backend Go est l'unique client de la base Postgres+PostGIS ; les fronts ne
touchent jamais la base directement.

## Déploiement

La cible de production est **Railway** (API Go + base Postgres+PostGIS managée),
décrite dans [`deploy/RAILWAY.md`](deploy/RAILWAY.md) et pilotée en config-as-code
par [`services/api/railway.toml`](services/api/railway.toml). Un déploiement
**VPS derrière Caddy** (TLS automatique) reste documenté comme alternative dans
[`deploy/docker-compose.yml`](deploy/docker-compose.yml).

> ⚠️ **RGPD — région UE obligatoire.** La base contient des données personnelles :
> elle **doit** être hébergée dans l'UE. La production actuelle tourne en région US
> (dette de conformité connue à corriger : recréer la base en région UE d'Amsterdam
> `europe-west4` avant toute mise en service réelle).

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
