#!/usr/bin/env bash
#
# release-testflight.sh — Build production iOS + envoi sur TestFlight (En Plein Air)
#
# ── Prérequis (une seule fois) ────────────────────────────────────────────────
#   • eas login                → compte Expo « tharsan71 »
#   • Compte Apple Developer payant (Team 9M6324GD46)
#   • Recommandé : App Store Connect API Key (.p8), créée sur
#     App Store Connect → Users and Access → Integrations → Keys
#     (elle évite de retaper l'Apple ID et permet le mode --non-interactive)
#
#   ⚠️  Le TOUT PREMIER build est INTERACTIF : EAS demande le login Apple pour
#       créer le certificat de distribution + le profil. Les builds suivants
#       peuvent tourner en --non-interactive.
#
# ── Étapes MANUELLES restantes (UI web App Store Connect, non scriptables) ─────
#   1. (si pas auto-créé par eas submit) Apps → + → New App
#        · Plateforme iOS · Nom « En Plein Air » · Langue Français
#        · Bundle ID : app.koumalabs.enpleinair · SKU : chaîne unique libre
#      → récupérer l'« Apple ID » de l'app (ascAppId) et le mettre dans eas.json
#   2. TestFlight → Test Information : description beta + email de contact
#   3. TestFlight → External Testing → créer un groupe (ex. « Amis »)
#        · testeurs par email, ou activer le « Public Link » (URL partageable)
#   4. Affecter le build au groupe → Submit for Beta Review (~24 h la 1re fois)
#   5. Testeurs : installer l'app TestFlight (App Store) + ouvrir le lien → Install
#      (un build TestFlight expire après 90 jours)
#
# ── Usage ─────────────────────────────────────────────────────────────────────
#   ./scripts/release-testflight.sh          # build production + envoi TestFlight
#   ./scripts/release-testflight.sh build     # build production seulement
#   ./scripts/release-testflight.sh submit    # envoi du dernier build seulement
#
set -euo pipefail

# Toujours exécuter depuis apps/mobile (jamais la racine du monorepo)
cd "$(dirname "$0")/.."

CMD="${1:-all}"

case "$CMD" in
  build)
    # Build production signé (distribution: store)
    eas build --profile production --platform ios
    ;;
  submit)
    # Envoie le dernier build production sur TestFlight
    eas submit --profile production --platform ios --latest
    ;;
  all)
    # Build + upload TestFlight en une seule passe
    eas build --profile production --platform ios --auto-submit
    ;;
  *)
    echo "Usage: $0 [build|submit|all]" >&2
    exit 1
    ;;
esac
