---
name: verify
description: Vérifier un changement de l'app mobile en conditions réelles — dev build iOS piloté par Maestro
---

# Vérifier l'app mobile (dev build iOS + Maestro)

## Prérequis d'environnement (à vérifier avant de conclure BLOCKED)

- Simulateur démarré : `xcrun simctl list devices booted`
- App installée : `xcrun simctl get_app_container booted app.koumalabs.enpleinair`
- Base PostGIS : `docker compose ps` (port 54322) — sinon `make db-up`
- API Go : `curl http://localhost:8781/health` — sinon `make api`
- Metro : `curl http://localhost:8081/status` — sinon `cd apps/mobile && pnpm start`

Le dev build recharge le bundle JS depuis Metro à chaque lancement : un
changement JS/TS ne demande **aucun rebuild natif**, un simple `launchApp`
(stopApp) suffit pour tester le code frais.

## Lancer les flows Maestro

- Java n'est pas dans le PATH des sessions non interactives :
  `export JAVA_HOME=/opt/homebrew/opt/openjdk && export PATH="$JAVA_HOME/bin:$PATH"`
- La plupart des flows exigent une position simulée près de Chamonix :
  `xcrun simctl location booted set 45.94,6.80`
- `maestro test apps/mobile/maestro/<flow>.yaml` — les captures
  (`takeScreenshot: shots/…`) s'écrivent **relativement au cwd** : lancer
  depuis un dossier temporaire pour un essai jetable, depuis
  `apps/mobile/maestro/` pour alimenter le dossier `shots/` du repo.

## Pièges

- **Maestro ré-accorde toutes les permissions au `launchApp`** : un
  `xcrun simctl privacy revoke` externe est annulé au lancement suivant.
  Pour tester un refus, le déclarer dans le flow :
  `launchApp: { permissions: { location: never } }` (valeurs iOS pour
  location : `always` / `inUse` / `never` — pas allow/deny).
- La position utilisateur et le niveau de zoom sont des états MapLibre
  invisibles pour l'arbre d'accessibilité : les vérifier visuellement en
  lisant les captures.
- Artefacts d'un échec (capture + hiérarchie UI) : `~/.maestro/tests/<horodatage>/`.
