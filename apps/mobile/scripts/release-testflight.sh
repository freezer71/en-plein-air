#!/usr/bin/env bash
#
# release-testflight.sh — Build production iOS EN LOCAL + envoi sur TestFlight
#
# Le build tourne sur cette machine (`eas build --local`) : zéro quota EAS
# consommé (le plan Free en a 15/mois), buildNumber auto-incrémenté côté
# serveur EAS, ipa signé écrit dans apps/mobile/build-<timestamp>.ipa.
# Processus validé sur les builds 20-23 (2026-07-19/20).
#
# ── Prérequis (une seule fois) ────────────────────────────────────────────────
#   • eas login                → compte Expo « tharsan71 »
#   • brew install fastlane    → requis par le build local (signature/export)
#   • Compte Apple Developer payant (Team 9M6324GD46)
#   • App Store Connect API Key stockée chez EAS (déjà en place : elle permet
#     le --non-interactive du submit)
#
#   ⚠️  Toujours lancé depuis apps/mobile (le script s'en charge) : depuis la
#       racine du monorepo, EAS échoue sur « git add --intent-to-add eas.json ».
#   Les échecs `expo doctor` en début de build sont non bloquants.
#
# ── Étapes MANUELLES restantes (UI web App Store Connect, non scriptables) ─────
#   1. TestFlight → Test Information : description beta + email de contact
#   2. TestFlight → External Testing → groupe de testeurs (ou Public Link)
#   3. Affecter le build au groupe → Submit for Beta Review (~24 h la 1re fois)
#   4. Pour remplacer le build d'une version en vérification App Store :
#      annuler la soumission → détacher l'ancien build → attacher le nouveau
#      → « Envoyer pour vérification »
#
# ── Usage ─────────────────────────────────────────────────────────────────────
#   ./scripts/release-testflight.sh          # build local + envoi TestFlight
#   ./scripts/release-testflight.sh build     # build local seulement
#   ./scripts/release-testflight.sh submit    # envoi du dernier ipa local
#
set -euo pipefail

# Toujours exécuter depuis apps/mobile (jamais la racine du monorepo)
cd "$(dirname "$0")/.."

command -v eas >/dev/null || { echo "eas-cli introuvable (npm i -g eas-cli)" >&2; exit 1; }

CMD="${1:-all}"

# Dernier ipa horodaté écrit par un build local dans apps/mobile.
latest_ipa() { ls -t build-*.ipa 2>/dev/null | head -1 || true; }

build_local() {
  command -v fastlane >/dev/null || {
    echo "fastlane introuvable (brew install fastlane) — requis par le build local" >&2
    exit 1
  }
  if [[ -n "$(git status --porcelain -- . 2>/dev/null)" ]]; then
    echo "⚠️  Modifications non commitées dans apps/mobile : le build embarquera l'état du worktree." >&2
  fi
  eas build --profile production --platform ios --local --non-interactive
}

submit_latest() {
  local ipa
  ipa="$(latest_ipa)"
  [[ -n "$ipa" ]] || { echo "Aucun build-*.ipa trouvé dans apps/mobile — lancer d'abord un build" >&2; exit 1; }
  echo "→ Envoi de $ipa vers App Store Connect (TestFlight)"
  eas submit --profile production --platform ios --path "$ipa" --non-interactive
}

case "$CMD" in
  build)
    build_local
    ;;
  submit)
    submit_latest
    ;;
  all)
    build_local
    submit_latest
    ;;
  *)
    echo "Usage: $0 [build|submit|all]" >&2
    exit 1
    ;;
esac
