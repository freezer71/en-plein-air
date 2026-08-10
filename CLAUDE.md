# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Vue d'ensemble

En Plein Air — app de rando & bivouac en France : catalogue de sentiers issu d'OSM, guidage GPS consultable hors-ligne, météo montagne. V1 100 % française (routes, UI, commentaires, logs, messages d'erreur : tout est en français).

Décisions d'architecture actées :
- Backend Go **monolithe** déployé sur **Railway** (guide : `deploy/RAILWAY.md` ; l'alternative VPS Docker Compose + Caddy reste dans `deploy/`). Pas de microservices.
- **Postgres+PostGIS hébergé sur Railway** (service dédié avec volume, région UE — Amsterdam). L'API Go en est le **seul client** — jamais d'accès direct DB depuis les fronts.
- Auth **maison** (JWT + refresh tokens), pas de service tiers.

Le monorepo contient deux mondes disjoints :
- **TypeScript** : `apps/*` + `packages/*` — pnpm workspaces (`pnpm@10.33.0`, Node ≥24) + Turborepo. `services/*` et `tooling/*` sont **hors** workspace pnpm (`tooling/promo-video` a son propre npm — voir « Vidéo promo »).
- **Go** : `services/api` (go 1.26) — piloté par le `Makefile` racine, pas par pnpm.

`.npmrc` contient `node-linker=hoisted` : requis par Metro/React Native, ne pas le changer.

## Commandes

### TypeScript (racine)
```bash
pnpm install
pnpm dev | build | test | typecheck | lint    # délégué à turbo
pnpm --filter @epa/core test                   # tests vitest d'un seul package
```
Normal et attendu : `apps/web` n'a ni `lint` ni `test`, `apps/mobile` n'a pas de `test` (sa suite de tests = flows Maestro).

### Go + base de données (Makefile racine)
```bash
make db-up            # PostGIS local (imresamu/postgis:17-3.5) sur le port 54322
make migrate          # migrations goose (aussi: migrate-down, migrate-status)
make api              # go run ./cmd/api sur le port 8781
make psql             # shell psql sur la DB locale
make db-reset         # down -v + up + migrate
make test-integration # crée epa_test puis go test -p 1 ./...
```

### Tests Go
```bash
cd services/api && go test ./...   # unitaires seuls (intégration skippée sans TEST_DATABASE_URL)
# Un seul test, avec DB :
cd services/api && TEST_DATABASE_URL=postgres://epa:epa@localhost:54322/epa_test \
  go test ./internal/trails -run TestXxx
```
Avec DB, `-p 1` est **obligatoire** sur `./...` : les packages `auth` et `trails` partagent `epa_test` et se TRUNCATE mutuellement.

### Maestro (tests mobile)
```bash
maestro test apps/mobile/maestro/<flow>.yaml
```
Prérequis : simulateur iOS démarré + dev build `app.koumalabs.enpleinair` installé, `make db-up` + `make api` + `pnpm start` (Metro), `export JAVA_HOME=/opt/homebrew/opt/openjdk`, et pour la plupart des flows une position simulée près de Chamonix : `xcrun simctl location booted set 45.94,6.80`. Détails dans le skill scoped `apps/mobile:verify`.

## Règle critique : contrat d'API

`services/api/openapi.yaml` est la **source de vérité écrite à la main** du contrat REST. Les handlers Go l'implémentent manuellement ; le client TS est généré depuis.

Toute modification d'API suit ce cycle, dans l'ordre :
1. Mettre à jour `services/api/openapi.yaml` (et les handlers Go).
2. `pnpm --filter @epa/api-client generate` (régénère `packages/api-client/src/schema.d.ts`).
3. Committer le `schema.d.ts` régénéré — la CI relance `generate` et échoue sur `git diff --exit-code` si le fichier n'est pas frais.

Ne jamais éditer `schema.d.ts` à la main.

## Backend Go (`services/api`)

- Binaires : `cmd/api` (serveur), `cmd/import-trails` (catalogue France par
  massifs : Overpass par tuiles + altimétrie IGN + cache/reprise dans
  `.import-cache/`), `cmd/backfill-spots`, `cmd/import-zones` (zones réglementaires bivouac depuis le WFS Géoplateforme/INPN, règles des parcs nationaux curées dans `internal/zones/regles.go` — `make import-zones`, prérequis de déploiement).
- Assemblage dans `internal/httpserver/server.go` : `New(cfg, pool, authSvc)`, routeur **chi v5**, tout sous `/v1` sauf `/health`. Sans `DATABASE_URL`, l'API démarre en mode dégradé (routes métier et auth non montées) — c'est voulu pour le dev.
- Pattern par domaine (`internal/<domaine>/`) : `handlers.go` expose `NewHandler(store).Mount(r, requireAuth[, requireAdmin])`, persistance dans `store_pg.go` (pgx v5). Seul `auth` a une interface `Store` ; `trails`/`trips` utilisent un `*PgStore` concret et n'abstraient par interface que les dépendances **externes** (`ElevationFetcher`, `geocode.Fetcher`, `IdentityVerifier`…) pour injecter des fakes en test.
- Erreurs : sentinelles par domaine (`trails.ErrNotFound`, `auth.ErrEmailTaken`…) comparées via `errors.Is` ; réponse JSON uniforme `{"code": "...", "message": "..."}` avec codes stables (`invalid_near`, `not_found`…). Côté auth, ne jamais divulguer de détail permettant l'énumération de comptes (login échoue toujours en `invalid_credentials`).
- Pagination : offset/limit ; `nextOffset` renvoyé seulement si la page est pleine, jamais de COUNT global.
- Auth : access JWT HS256 (TTL 15 min) + refresh **opaques** stockés hachés, avec rotation et détection de réutilisation (réutilisation ⇒ révocation de la session). Mots de passe argon2id, min 12 caractères. `RequireAdmin` relit le rôle en base à chaque requête.
- DB : migrations **goose** numérotées dans `migrations/` (annotations `-- +goose Up/Down`), SQL brut avec fonctions PostGIS, conventions uuid PK / `timestamptz` / soft-delete `deleted_at`.
- Tests d'intégration : gated par `TEST_DATABASE_URL` (sinon `t.Skip`) ; le helper applique goose, TRUNCATE, puis insère les fixtures.
- Config : variables d'env `EPA_*` centralisées dans `internal/config/config.go` (hors dev, `DATABASE_URL` et `EPA_JWT_SECRET` sont obligatoires). `.env.example` racine à copier en `.env`. Logs slog JSON en français.
- Proxys amont : `internal/geocode` (IGN Géoplateforme) et `internal/weather` (Open-Meteo, cache 10 min) masquent le fournisseur ; base URL surchargée par env pour les tests.

## Mobile (`apps/mobile`)

- Expo SDK 57 + expo-router (typedRoutes + reactCompiler activés dans `app.config.ts`), carte **MapLibre RN**, état **zustand**.
- **Pas de react-query** : data fetching via le hook maison `src/lib/use-loadable.ts` + cache disque offline `src/lib/api-cache.ts` (les données restent consultables en montagne, marquées `stale`). Respecter ce pattern offline-first.
- Structure : `src/app/` = routes en français ; `src/features/<domaine>/` avec `api.ts` (fetchs typés + hooks `use*`) et l'état du domaine ; composants partagés dans `src/components/` (pas colocalisés dans les features) ; transverse dans `src/lib/`.
- Styling : `StyleSheet` RN + tokens `src/constants/theme.ts` (`Colors`, `Fonts`, `Spacing`) — pas de NativeWind. Fonts Fraunces (display) + Archivo (body).
- Session : `src/features/auth/session.ts` — store zustand + fetch auth-aware (refresh transparent sur 401), tokens dans `expo-secure-store`.
- Vérifier un changement en conditions réelles : skill scoped `apps/mobile:verify`.

## Web (`apps/web`)

- Next.js 16 App Router + React 19, Tailwind CSS v4, carte maplibre-gl. `next.config.ts` déclare `transpilePackages` pour les `@epa/*` (consommés en source TS, sans build).
- Deux chemins data distincts — ne pas les mélanger :
  - Server Components : `src/lib/api.ts` (client sans auth, `next: { revalidate: 60|300 }`, `PAGE_SIZE = 24`).
  - Client : `src/lib/web-session.ts` (zustand + refresh transparent sur 401, tokens en localStorage).
- Routes en français (`/sentiers`, `/connexion`, `/favoris`…) ; composants à plat dans `src/components/`.
- Vérifier un changement en conditions réelles : skill scoped `apps/web:verify` (dont le gotcha Suspense/onglet en arrière-plan).

## Packages (`packages/*`)

- `@epa/api-client` : wrapper typé autour d'`openapi-fetch` (`createClient(baseUrl, { fetch? })`) — le `fetch` injectable sert au refresh 401 des deux apps. Généré, ne pas éditer `schema.d.ts`.
- `@epa/core` : logique pure TS (géo, formats, checklists, guidage) avec tests vitest colocalisés (`*.test.ts`). C'est ici que va la logique partageable entre apps.
- `@epa/i18n` : i18next FR-only (`src/locales/fr/common.json`) ; chaque app crée son instance via `createI18n()`. **Toute chaîne UI passe par `t()`** — pas de texte en dur dans les composants.
- `@epa/config` : `tsconfig.base.json` strict (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) étendu par les packages.

## Vidéo promo (`tooling/promo-video`)

Vidéo de lancement en motion design **Remotion** (V9 « UI plein cadre », 38,98 s, 9:16 + 16:9). Projet **npm autonome hors workspace pnpm** — `npm install` dans le dossier, jamais pnpm.

```bash
cd tooling/promo-video
npm install               # première fois
npx remotion studio       # prévisualiser / scruber les compositions
npm run render:9x16       # → out/promo-9x16.mp4 (h264 crf 16)
npm run render:16x9       # → out/promo-16x9.mp4
npm run mix               # régénère public/audio/mix.m4a (musique + SFX)
npm run vo                # (VO désactivée) régénère les clips Voxtral + vo.ts
```

Architecture — tout est piloté par **`src/durees.ts`** (chapitres, durées, offsets, drapeau `VO_ACTIVE=false`) :
- `src/scenes/index.tsx` : registre chapitre → scène ; `src/PromoVideo.tsx` assemble en coupes franches.
- UI recomposées en React (`src/ui/Panneaux.tsx`, `PhoneGuidage.tsx`) — jamais de capture d'écran ; textes écran dans `src/cartons/` (kickers + lignes éditoriales, la vidéo est **sans voix**).
- Duo de randonneurs (`src/personnage/`) en **décor interactif** : il gravit les profils altimétriques (`MarcheursSurProfil`), s'arrête sur l'alerte, part à l'allumage météo — jamais en gros plan.
- Audio : `scripts/mixage.mjs` mixe musique (-18 LUFS) + SFX Mixkit aux timings dérivés de `durees.ts` → un seul `<Audio>` dans la composition. Après tout changement de durées : relancer `npm run mix` avant le rendu.
- Règles DA héritées de l'app : palette papier/encre/blaze de `globals.css`, Fraunces + Archivo, zéro emoji (copie du registre d'icônes dans `src/ui/icones.tsx`), pas de `filter` CSS sous la caméra, tout dérive de `useCurrentFrame`.
- Garde-fous éditoriaux : iOS seul (« Android arrive »), zone pilote Chamonix, caveat bivouac à l'écran, attributions au CTA (Météo-France, OSM, IGN, DIN 33466, musique si CC BY).
- Ignorés par git : `out/`, `node_modules/`, artefacts audio de travail (`battle/`, `candidates/`, `vo/brut/`). Le contexte détaillé des choix (et des pistes rejetées) vit dans la mémoire persistante `promo-video-workflow`.

## Conventions transverses

- Fichiers en kebab-case partout (`explore-map.tsx`, `use-loadable.ts`, `01-inscription.yaml`) ; alias `@/*` → `src/*` dans les deux apps.
- URL de l'API : mobile `EXPO_PUBLIC_API_URL`, web `EPA_API_URL` (serveur) / `NEXT_PUBLIC_EPA_API_URL` (client) — défaut `http://localhost:8781/v1` partout.
- Identité carto partagée : fond OpenFreeMap « liberty » par défaut + bascule Plan IGN ; chaque app a son propre `lib/map-styles.ts` (web) / `src/lib/map-styles.ts` (mobile).
- **Aucun emoji dans l'UI** (ni dans les chaînes i18n, ni en dur dans les composants). Tout pictogramme vient du registre `UI_ICONS` de `@epa/core` (`packages/core/src/icons/`) : facture « carte topo » viewBox 24×24, trait 2, jointures rondes. Chaque app n'a que le rendu — `apps/mobile/src/components/icons.tsx` (react-native-svg) et `apps/web/src/components/icons.tsx` (SVG DOM, `currentColor`) — plus `iconSvgMarkup()` pour le HTML injecté (marqueurs MapLibre, infobulles). La règle est tenue par `packages/core/src/icons/no-emoji.test.ts`, qui scanne les sources en CI.
- Modèle d'auth identique dans les deux apps : access token en mémoire + refresh rotatif, clés de stockage `epa.accessToken` / `epa.refreshToken` (secure-store côté mobile, localStorage côté web).

## CI (`.github/workflows/ci.yml`)

Deux jobs sur push `main` et toute PR :
- `ts` : `pnpm install --frozen-lockfile` → fraîcheur de `schema.d.ts` (voir « Règle critique ») → `pnpm typecheck` → `pnpm test`.
- `go` : service PostGIS → `go vet ./...` → `go test ./...` (avec `TEST_DATABASE_URL`) → `docker build`.

## Déploiement (prod)

- **API : Railway** — projet « En Plein Air », service `en-plein-air` (déployé depuis GitHub, Root Directory `services/api`, build Dockerfile piloté par `services/api/railway.toml`, migrations goose appliquées en `preDeployCommand`) + service `postgis`. Détails et premier déploiement : `deploy/RAILWAY.md`.
- **Domaines API** : `https://api.enpleinair.koumalabs.org` (custom, CNAME Cloudflare en DNS-only vers l'edge Railway) et `https://en-plein-air-production.up.railway.app` (domaine de service, utile en secours). Si l'edge Railway ressert un jour le certificat wildcard `*.up.railway.app` à la place du cert du domaine custom (désync connue), forcer la resynchronisation : `railway domain update <domaine> --port 8081` puis `--port 8080`.
- **Web : Vercel** — projet `en-plein-air` (racine `apps/web`) ; `EPA_API_URL` et `NEXT_PUBLIC_EPA_API_URL` pointent `https://api.enpleinair.koumalabs.org/v1`. Site : `https://enpleinair.koumalabs.org`.
- **DNS** : zone `koumalabs.org` chez Cloudflare (enregistrements en DNS-only, pas de proxy).
- Le déploiement n'est pas déclenché par la CI : Railway build sur push GitHub, Vercel idem ; `deploy/` garde aussi le Compose + Caddyfile de l'alternative VPS.
