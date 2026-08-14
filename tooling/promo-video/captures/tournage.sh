#!/usr/bin/env bash
# Tournage des clips V12 : enregistre le simulateur pendant qu'un flow
# Maestro joue la scène, puis post-traite (rognage, largeur 1080, muet).
# Usage : ./tournage.sh <nom> <flow.yaml> <duree_s> [debut_rognage_s]
#
# Prérequis (voir captures/README.md) : simulateur iOS booté avec le dev
# build app.koumalabs.enpleinair installé, Metro démarré, JAVA_HOME exporté.
#
# REPRISE=1 ./tournage.sh <nom> <flow> <duree> <debut>
#   ne rejoue NI l'enregistrement NI le flow : re-rogne le brut déjà présent.
#   C'est le mode à utiliser pour caler debut/duree (voir README) — un brut
#   se retrime autant de fois qu'on veut, sans repasser par le simulateur.
set -euo pipefail
cd "$(dirname "$0")"

NOM="$1"; FLOW="$2"; DUREE="$3"; DEBUT="${4:-0}"
BRUT="brut/${NOM}-brut.mp4"
mkdir -p brut ../public/captures

if [ "${REPRISE:-0}" != "1" ]; then
  # Repartir d'un fichier neuf : un brut laissé par une prise interrompue
  # (Ctrl-C, flow tué sur timeout) n'a pas d'atome `moov` et `recordVideo`
  # ne le réécrit pas proprement — le nouvel enregistrement finit alors
  # illisible (« moov atom not found »).
  rm -f "$BRUT" "$BRUT".sb-* 2>/dev/null || true

  xcrun simctl io booted recordVideo --codec h264 --mask ignored "$BRUT" &
  REC=$!
  sleep 1
  maestro test "flows/${FLOW}"
  sleep 1
  # SIGINT (et non SIGTERM/KILL) : c'est le seul signal sur lequel
  # `simctl io recordVideo` ferme le conteneur et écrit l'atome `moov`.
  kill -INT "$REC"; wait "$REC" || true
  sleep 1

  if ! ffprobe -v error -show_entries format=duration -of csv=p=0 "$BRUT" >/dev/null 2>&1; then
    echo "ÉCHEC : $BRUT illisible (enregistrement non finalisé)." >&2
    exit 1
  fi
fi

# `simctl io recordVideo` produit du VFR (quelques images par seconde sur les
# plans statiques) : on force du 30 fps constant, sinon le clip saccade au
# montage Remotion et sa durée réelle ne correspond pas à la fenêtre demandée.
# `-t` DOIT rester une option de SORTIE (après -i) : placé en entrée sur ce
# VFR, il coupe sur les timestamps source et rend une durée fantaisiste
# (5 s demandées → 6,9 s obtenues, vérifié au tournage).
ffmpeg -v error -y -ss "$DEBUT" -i "$BRUT" -t "$DUREE" -an \
  -vf "fps=30,scale=1080:-2" -c:v libx264 -crf 18 -preset slow \
  -pix_fmt yuv420p -movflags +faststart \
  "../public/captures/${NOM}.mp4"
echo "OK : public/captures/${NOM}.mp4"
ffprobe -v error -select_streams v:0 \
  -show_entries stream=width,height,pix_fmt,nb_read_frames \
  -show_entries format=duration -count_frames -of default=nw=1 \
  "../public/captures/${NOM}.mp4"
