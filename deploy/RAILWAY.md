# Déploiement de l'API sur Railway

Ce guide déploie **l'API Go et une base Postgres+PostGIS, toutes deux sur Railway**.
Alternative au déploiement VPS (`docker-compose.yml` + `Caddyfile` de ce dossier).

Le code est déjà prêt : l'API écoute sur `$PORT` (injecté par Railway) et les
migrations sont appliquées automatiquement avant chaque démarrage via le binaire
`cmd/migrate` (`preDeployCommand` dans `services/api/railway.toml`).

## Prérequis

- Un compte Railway et le repo poussé sur GitHub.
- (Recommandé) La CLI Railway : `npm i -g @railway/cli` puis `railway login`.

## 1. Projet + base de données PostGIS

1. Créer un projet Railway. **Choisir la région UE — Amsterdam (`europe-west4`)**
   pour le RGPD (peut nécessiter un plan payant).
2. Ajouter un service depuis l'image Docker **`postgis/postgis:17-3.5`**
   (aligné sur la base locale). *New → Empty Service → Source = Docker Image.*
3. Attacher un **volume** au service, monté sur `/var/lib/postgresql/data`.
4. Variables du service DB :
   - `POSTGRES_USER=epa`
   - `POSTGRES_PASSWORD=<mot de passe fort>`
   - `POSTGRES_DB=epa`
   - `PGDATA=/var/lib/postgresql/data/pgdata` *(sous-dossier : évite le conflit
     `lost+found` du volume Railway au premier init)*
5. Déployer et vérifier dans les logs que Postgres démarre.

## 2. Service API (depuis le repo GitHub)

1. Ajouter un service **GitHub Repo** pointant sur ce dépôt, sur la branche qui
   contient les fichiers de déploiement (`Dockerfile`, `railway.toml`, `cmd/migrate`).
2. **AVANT le premier déploiement**, régler *Settings → Source →*
   **Root Directory = `services/api`**.
   > ⚠️ Réglage indispensable. Sans lui, Railway build depuis la racine du
   > monorepo, ne voit ni `railway.toml` ni le `Dockerfile` (qui sont sous
   > `services/api/`), lance Railpack sur le workspace pnpm et échoue avec
   > `✖ No start command detected`. Avec ce réglage, Railway lit
   > `services/api/railway.toml` (builder Dockerfile, healthcheck, preDeploy).
   Si le service a déjà échoué : régler le Root Directory puis *Redeploy*.
3. Variables du service API (voir `deploy/.env.railway.example`) :
   - `EPA_ENV=prod`
   - `EPA_JWT_SECRET=<openssl rand -base64 48>`
   - `DATABASE_URL=postgresql://epa:${{Postgres.POSTGRES_PASSWORD}}@${{Postgres.RAILWAY_PRIVATE_DOMAIN}}:5432/epa?sslmode=disable`
     *(référence vers le service DB — adapter `Postgres` au nom réel du service ;
     `sslmode=disable` car le réseau privé Railway n'a pas de TLS)*
   - `EPA_CORS_ORIGINS=https://<domaine-web>` (origines des fronts autorisées)
   - Optionnels : `EPA_APPLE_CLIENT_ID`, `EPA_GOOGLE_CLIENT_ID`, `EPA_WEATHER_URL`, `EPA_GEOCODE_URL`
   - **Ne pas** définir `PORT` (injecté par Railway).

## 3. Première migration

Railway ne garantit pas l'exécution du `preDeployCommand` au **tout premier**
déploiement. Appliquer donc les migrations une fois manuellement :

1. Sur le service DB : *Settings → Networking → activer le **TCP Proxy*** (expose
   un domaine + port publics).
2. En local, avec l'URL publique du proxy :
   ```bash
   DATABASE_URL="postgresql://epa:<POSTGRES_PASSWORD>@<RAILWAY_TCP_PROXY_DOMAIN>:<RAILWAY_TCP_PROXY_PORT>/epa" \
     make migrate
   # équivalent : cd services/api && DATABASE_URL="…" go run ./cmd/migrate
   ```
3. Les déploiements suivants migreront tout seuls via `preDeployCommand`.

> `/health` renvoie `200 {"db":"ok"}` seulement quand la base est joignable.
> Le `preDeployCommand` échoue (et bloque le déploiement) si la base est
> injoignable — comportement voulu.

## 4. Domaine public

Sur le service API : *Settings → Networking → **Generate Domain*** (ou brancher un
domaine custom). Railway fournit alors `https://<api>.up.railway.app` avec TLS.

## 5. Peupler la base (optionnel)

Depuis le local, via le TCP proxy public — catalogue France par grands
massifs (Alpes, Pyrénées, Corse, Massif central, Vosges, Jura) :
```bash
DATABASE_URL="postgresql://epa:<pwd>@<proxy>:<port>/epa" \
  go run ./services/api/cmd/import-trails            # tous les massifs (~une nuit)
# ou un massif d'abord :
DATABASE_URL="..." go run ./services/api/cmd/import-trails -massifs vosges
```
L'import est relançable : caches et marqueurs de reprise dans
`.import-cache/` (gitignoré). Une interruption ne perd rien ; relancer la
même commande reprend où elle s'était arrêtée. En fin de run complet, les
sentiers catalogue des massifs couverts absents de l'import sont
soft-supprimés (`deleted_at`) — les traces utilisateurs ne sont jamais
touchées. Pour rafraîchir le catalogue plus tard : supprimer
`.import-cache/` puis relancer.

Les marqueurs de reprise sont propres à chaque base cible (scope dérivé de
`DATABASE_URL`) : un run local puis un run prod avec le même `.import-cache/`
ré-importent donc bien en prod — seules les réponses Overpass et
l'altimétrie IGN, indépendantes de la base, sont partagées entre les deux.

Après un run complet, vérifier le volume purgé (une régression massive
signale souvent un souci amont — Overpass en panne, tuiles en échec — plutôt
qu'une vraie disparition de sentiers) :
```sql
SELECT count(*) FROM trails WHERE deleted_at IS NOT NULL;
```

Chaque sentier est enrichi de ses POI (eau, camp) et spots de bivouac.
`cmd/backfill-spots` reste disponible pour recalculer cet enrichissement
sans réimporter le catalogue :
```bash
DATABASE_URL="postgresql://epa:<pwd>@<proxy>:<port>/epa" go run ./services/api/cmd/backfill-spots
```

Les zones réglementaires bivouac (couche carte + encart des fiches) viennent
d'un import séparé, idempotent, à relancer de temps en temps (les périmètres
INPN évoluent au rythme des décrets) :
```bash
DATABASE_URL="postgresql://epa:<pwd>@<proxy>:<port>/epa" go run ./services/api/cmd/import-zones
```
Sans cet import, la table `zones_bivouac` est vide : la couche carte ne montre
rien et toutes les fiches annoncent « aucune interdiction nationale connue ».

## 6. Repointer les fronts

Mettre à jour les variables d'environnement des apps (là où elles sont déployées) :
- **Mobile** : `EXPO_PUBLIC_API_URL=https://<api>.up.railway.app/v1`
- **Web** : `EPA_API_URL` et `NEXT_PUBLIC_EPA_API_URL=https://<api>.up.railway.app/v1`

## Vérification

```bash
curl https://<api>.up.railway.app/health          # 200 {"status":"ok","env":"prod","db":"ok"}
curl "https://<api>.up.railway.app/v1/trails?..."  # 200 (après import)
```
Vérifier aussi la ligne « migrations appliquées » dans les logs du `preDeployCommand`.

## Notes

- **Image alpine** (et non distroless) : nécessaire au shell du `preDeployCommand` ;
  `ca-certificates` y est ajouté pour les appels HTTPS sortants.
- **Sauvegardes** : penser à activer les backups du volume Postgres (Railway).
- **Écart avec l'archi actée** (CLAUDE.md : « Supabase = Postgres managé UE ») :
  héberger la DB sur Railway impose de bien choisir la région UE.
