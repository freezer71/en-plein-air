# Tournage V12 (T4) — captures réelles simulateur

État au **2026-08-14** : **9 clips sur 9 livrés** dans `public/captures/`,
tournés sur l'API de **PROD** (`https://api.enpleinair.koumalabs.org/v1`),
sauf la couche météo d'`orage.mp4` (voir « Repli météo »).

Contrat respecté par les 9 : h264, largeur **1080** (1080×2348), `yuv420p`,
**30 fps constant**, **muet** (un seul flux vidéo).

## Pile requise

- Simulateur iOS **booté** avec le dev build `app.koumalabs.enpleinair`
  installé (iPhone 17 Pro, iOS 26.4 pour cette session).
- `export JAVA_HOME=/opt/homebrew/opt/openjdk && export PATH="$JAVA_HOME/bin:$PATH"`
  (requis par Maestro en session non interactive).
- Metro depuis `apps/mobile` : `pnpm start --clear`.
- Position d'ambiance + barre de statut propre :
  ```bash
  xcrun simctl location booted set 45.94,6.80
  xcrun simctl status_bar booted override --time "9:41" --batteryState charged \
    --batteryLevel 100 --cellularBars 4 --operatorName ""
  ```

## PIÈGE N° 1 — l'URL d'API ne se passe PAS en variable de shell

C'est ce qui a bloqué la première tentative de tournage (8 clips sur 9
perdus, diagnostiqués à tort comme un « bug réseau JS→natif »).

`apps/mobile/.env.local` (gitignoré, override de dev local) contient
`EXPO_PUBLIC_API_URL=http://localhost:8781/v1`. En SDK 57, Expo compile les
variables `EXPO_PUBLIC_*` dans un **module virtuel** (`_expoVirtualEnv`) bâti
à partir des fichiers `.env*` **seuls** — et `.env.local` est prioritaire sur
`.env`. Le `EXPO_PUBLIC_API_URL=… pnpm start` de la ligne de commande n'entre
PAS dans ce module : le code de l'app (`session.ts` lit
`_expoVirtualEnv.env.EXPO_PUBLIC_API_URL`) continue d'appeler
`http://localhost:8781`, où aucune API ne tourne → `NSURLErrorDomain -1004
« Connexion au serveur impossible »` (ECONNREFUSED, `_kCFStreamErrorCodeKey=61`)
sur **toutes** les requêtes, quel que soit l'hôte qu'on croit avoir configuré.
Safari et les tuiles MapLibre (réseau natif) marchent pendant ce temps, ce qui
donne l'illusion d'un défaut propre au pont JS.

**Pour tourner : éditer `apps/mobile/.env.local`**, puis relancer Metro avec
`--clear` :

```bash
printf 'EXPO_PUBLIC_API_URL=https://api.enpleinair.koumalabs.org/v1\n' \
  > apps/mobile/.env.local
cd apps/mobile && pnpm start --clear
```

Et **remettre `http://localhost:8781/v1`** à la fin (c'est le réglage de dev
habituel de la machine ; ce fichier est gitignoré, rien ne le restaure tout
seul).

Vérification en 10 s que le bundle sert bien la bonne URL :

```bash
curl -s "http://localhost:8081/.expo/.virtual-metro-entry.bundle?platform=ios&dev=true&transform.routerRoot=src%2Fapp" \
  | grep -o '"EXPO_PUBLIC_API_URL": "[^"]*"'
```

À l'écran, le test qui ne trompe pas : l'onglet Explorer doit être constellé
de marqueurs de sentiers. La carte de Chamonix nue + l'encart « Zone pilote :
la vallée de Chamonix » = aucune donnée reçue.

## PIÈGE N° 2 — le catalogue de PROD n'a pas les mêmes sentiers que le local

Les flows de `apps/mobile/maestro/` visent **« Lac Cornu »**
(`lac-cornu-5370153`), qui n'existe **que** dans un catalogue importé en local :
`/v1/trails?q=Lac Cornu` renvoie 0 résultat en prod. Les flows de tournage
utilisent donc **« Sentier des Gardes »** (`sentier-des-gardes-2572951`),
première ligne de la liste au centre de carte par défaut
(`DEFAULT_NEAR = 45.9237, 6.8694`), donc atteignable sans scroll ni recherche.

Corollaire : on passe par la **liste** (`explore-toggle-mode` puis
`trail-<slug>`) et non par le marqueur de carte — un marqueur n'est cliquable
que s'il tombe dans le viewport, sinon Maestro boucle jusqu'au timeout.

## PIÈGE N° 3 — « Host recording is already in progress »

Si une prise est interrompue (flow tué sur timeout, Ctrl-C), CoreSimulator
garde le verrou d'enregistrement et tout `recordVideo` suivant échoue en
« Resource busy », en laissant un fichier vide ou sans atome `moov`. Tuer le
process ne suffit pas — il faut redémarrer le simulateur :

```bash
xcrun simctl shutdown <UDID> && sleep 5 && xcrun simctl boot <UDID>
xcrun simctl bootstatus <UDID> -b
# puis reposer position + barre de statut (elles ne survivent pas au reboot)
```

`tournage.sh` supprime désormais le brut avant chaque prise et vérifie que
l'enregistrement est lisible, pour échouer bruyamment au lieu de produire un
clip muet de fichier corrompu.

## Amorçage (une fois, avant le premier tournage)

`flows/_amorcage.yaml` connecte le dev build à Metro (deep link, app arrêtée)
et désactive la bulle flottante du menu dev (« Tools button ») — sinon elle
apparaît en haut à droite de **tous** les enregistrements. La préférence
persiste tant que l'app n'est ni réinstallée ni passée à `clearState`.

```bash
cd captures && maestro test flows/_amorcage.yaml
```

Les coordonnées du menu dev y sont relevées à l'écran (iPhone 17 Pro / iOS
26.4) ; sur un autre modèle, réouvrir le menu et les revérifier.

`flows/_preambule.yaml` est un sous-flow rejoué en tête de **chaque** clip
(`runFlow: _preambule.yaml` juste après `launchApp`) : il écarte en boucle les
superpositions transitoires (tutoriel dev-client, toast rouge ponctuel, écran
de bienvenue, sortie de guidage laissée active par `guider.yaml`) jusqu'à
l'écran Explorer. Il a servi pour de vrai — c'est lui qui termine la sortie
ouverte par `guider.yaml` avant `bivouac.yaml`.

## `tournage.sh`

```bash
./tournage.sh <nom> <flow.yaml> <duree_s> [debut_rognage_s]
REPRISE=1 ./tournage.sh <nom> <flow.yaml> <duree_s> <debut_s>   # re-rogne seulement
```

Enregistre le simulateur (`simctl io booted recordVideo`) pendant que le flow
Maestro joue, puis rogne en 1080 de large, muet, `yuv420p`, **30 fps
constant**, et ffprobe le résultat.

Deux points non négociables, appris au tournage :

- **`fps=30` est obligatoire.** `recordVideo` produit du VFR : sur un plan
  statique il ne sort que 3-4 images/s. Sans le filtre, un clip « de 5 s »
  faisait 26 images et saccadait.
- **`-t` doit rester une option de SORTIE** (après `-i`). En entrée sur ce
  VFR, il coupe sur les timestamps source et rend une durée fantaisiste
  (5 s demandées → 6,9 s obtenues).

**Le calage se fait en deux temps**, jamais à l'aveugle : les bruts font 25 à
73 s pour 3 à 8 s utiles (lancement à froid + préambule + navigation). On
tourne une fois, puis on échantillonne des images du brut pour repérer la
fenêtre utile, et on re-rogne autant de fois que nécessaire avec `REPRISE=1`
— sans repasser par le simulateur. Planche contact express :

```bash
for t in 25 26 27 28; do
  ffmpeg -v error -ss $t -i brut/cta-brut.mp4 -frames:v 1 -update 1 \
    -vf scale=250:-2 /tmp/f_$t.png -y
done
```

Attention : le `-ss` en seek rapide sur ce VFR n'est pas parfaitement
reproductible entre l'échantillonnage et le rognage — prévoir une ou deux
itérations de réglage fin.

## Clip → flow → durée livrée

| Clip | Flow | Cible | Livré | Contenu à l'écran |
|---|---|---|---|---|
| `appel.mp4` | `appel.yaml` | ~5 s | 5,00 s | La carte se pose : tuiles, puis marqueurs de sentiers, puis zones bivouac |
| `prep-carte.mp4` | `prep-carte.yaml` | ~3 s | 3,00 s | Pan lent sur la vallée, les marqueurs suivent |
| `prep-filtres.mp4` | `prep-filtres.yaml` | ~3 s | 3,00 s | Liste → filtre « 1 · Facile » → « 2 · Modéré », la liste se recompose |
| `prep-checklist.mp4` | `prep-checklist.yaml` | ~3 s | 2,70 s | Guide du sac : 0/23 → 1/23 → 2/23 préparés |
| `prep-horsligne.mp4` | `prep-horsligne.yaml` | ~3 s | 2,77 s | « Télécharger la carte hors-ligne » → 0 % → 15 % → 30 % |
| `guider.mp4` | `guider.yaml` | ~6 s | 6,00 s | HUD de guidage, position qui avance sur le tracé, « Montée » → « Descente » |
| `orage.mp4` | `orage.yaml` | ~8 s | 7,27 s | Scroll jusqu'à « Météo sur place · Orage », « Quand partir » avec le jour en rouge et « Défavorable » |
| `bivouac.mp4` | `bivouac.yaml` | ~6 s | 5,27 s | Couche zones réglementaires : révélée sur la carte, légende comprise |
| `cta.mp4` | `cta.yaml` | ~5 s | 4,67 s | Carte posée, pan très lent |

## Piège : état local persistant

Deux clips salissent l'état de l'app pour le suivant. On le remet à zéro en
supprimant le fichier concerné dans le conteneur, app arrêtée — **jamais avec
`launchApp: clearState: true`**, qui réinitialise aussi la préférence
expo-dev-client et fait revenir la bulle du menu dev dans le cadre (défaut
constaté sur la première version de `prep-checklist.mp4`).

```bash
DC=$(xcrun simctl get_app_container booted app.koumalabs.enpleinair data)
xcrun simctl terminate booted app.koumalabs.enpleinair

# avant prep-checklist : les cases cochées persistent sur disque et le tap est
# une BASCULE — rejoué sur un état déjà coché, le flow DÉCOCHE (mauvais sens).
rm -f "$DC/Documents/generic-checklist.json"

# avant prep-horsligne (et avant orage, pour ne pas afficher « Carte
# téléchargée · Appuyez pour supprimer ») : packs de tuiles hors-ligne.
rm -f "$DC/Library/Application Support/app.koumalabs.enpleinair/.mapbox/cache.db"*
```

## Repli météo (orage.mp4) — choix retenu

La météo réelle du jour ne montrait ni « Défavorable » ni « Orage » à
Chamonix : les 7 pastilles de « Quand partir » étaient toutes vertes
(`weatherCode` < 95 partout, seuil « orage » dans
`packages/core/src/weather/index.ts`). Vérifié deux fois : directement sur
`api.open-meteo.com/v1/meteofrance`, puis à l'écran sur la fiche pendant le
tournage de `prep-horsligne.mp4`.

`orage.mp4` a donc été tourné derrière **`meteo-orage-proxy.mjs`** : un proxy
Node qui relaie tout le trafic vers la PROD (lecture seule) **sauf**
`GET /v1/weather`, où il répond une prévision orageuse fabriquée — même forme
condensée que renvoie l'API EPA (`services/api/internal/weather/weather.go`).
Tout le reste du clip (sentier, tracé, profil, checkpoints, réglementation
bivouac) vient donc de la vraie prod.

```bash
node meteo-orage-proxy.mjs 8790
printf 'EXPO_PUBLIC_API_URL=http://localhost:8790/v1\n' > ../../../apps/mobile/.env.local
cd ../../../apps/mobile && pnpm start --clear     # obligatoire, cf. PIÈGE N° 1
# … tourner orage.mp4 …
# puis remettre la prod (ou localhost:8781) dans .env.local et relancer Metro
```

Écart assumé au cahier des charges : celui-ci suggérait `make db-up && make
api` + `EPA_WEATHER_URL` local — écarté parce qu'il exige un catalogue de
sentiers importé en local (`make import-trails`, opération lourde) juste pour
changer un écran météo. Le proxy ne touche qu'à la météo.

Le mock donne, pour aujourd'hui : `weatherCode` 97, pluie 92 %, vent
58 km/h → score 0 → **« Défavorable »**, les 6 autres jours restant verts pour
que la rangée de pastilles contraste. À l'écran : « Météo sur place · 13 °C ·
Orage · 44 km/h », « Orage attendu vers 8 h », « Défavorable — Meilleur jour :
sam. 15 ».

## Règle : bruts jamais commités

`captures/brut/` est dans le `.gitignore` du projet promo-video. Seuls les
clips post-traités de `public/captures/` sont commités.
