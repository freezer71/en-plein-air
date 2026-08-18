# Rushes de banque — V14 « en vrai »

Série « hiking couple » Mixkit (licence Mixkit : gratuite, usage commercial,
attribution non requise — créditée quand même au CTA). Les pages ne proposent
que du 720p ; le 1080p existe au pattern d'URL
`https://assets.mixkit.co/videos/<id>/<id>-1080.mp4` (vérifié le 18/08/2026).
Fichiers non commités (83 Mo) — re-télécharger avec :

```bash
curl -o ciel.mp4     https://assets.mixkit.co/videos/43159/43159-1080.mp4
curl -o decision.mp4 https://assets.mixkit.co/videos/43162/43162-1080.mp4
curl -o couchant.mp4 https://assets.mixkit.co/videos/41063/41063-1080.mp4
```

| Fichier | Clip Mixkit | Contenu | Fenêtre utilisée (extrait) |
| --- | --- | --- | --- |
| `ciel.mp4` | 43159 (6,1 s, 23,976 fps) | Gros plan : il lève les yeux vers le ciel | 2,8 s → 5,3 s |
| `decision.mp4` | 43162 (6,1 s) | Deux-plans crépuscule, elle sourit — la décision | 2,4 s → 4,4 s |
| `couchant.mp4` | 41063 (12,1 s) | Silhouettes qui marchent au couchant | 1,2 s → 3,2 s |

## Rush téléphone-en-main (Pexels)

`consultation.mp4` (1080×1920, 24 fps, 1,92 s) est fabriqué depuis le rush
**Pexels 4763827** (« couple checking GPS », 2160×4096, licence Pexels —
gratuite, usage commercial). Téléchargement sans API :
`https://www.pexels.com/download/video/4763827/` avec un User-Agent
navigateur (302 vers le fichier UHD). Fenêtre propre 5,0 → 6,9 s (au-delà,
l'avant-bras traverse l'écran) ; crop 1:1 centré mains (visages hors champ =
raccord d'identité avec le couple Mixkit) + étalonnage crépuscule :

```bash
ffmpeg -ss 5.0 -t 1.9 -i px-4763827.mp4 \
  -vf "crop=1080:1920:1080:1847,eq=brightness=-0.06:contrast=1.02:saturation=0.8,colortemperature=temperature=5200" \
  -an -c:v libx264 -crf 16 consultation.mp4
```

### Incrustation par IA → `alerte-en-main.mp4`

L'incrustation CSS (transform rigide) a été rejetée au gate : c'est
désormais **l'IA qui compose et anime le plan** (`alerte-en-main.mp4`,
1076×1928, 24 fps, 5 s — fenêtre utilisée : 2,6 → 4,4 s, le doigt pointe
l'alerte). Pipeline Higgsfield (12,75 crédits le 18/08/2026) :

1. **Nano Banana Pro** (image, 2k, 9:16) : frame 0 de `consultation.mp4` +
   capture `captures/orage.mp4` à 1,7 s → la vraie UI posée sur l'écran
   noir (perspective, bezel, reflets, lueur sur les doigts). Job retenu :
   `6eeb2521-8312-4d91-b8c5-aecc2f018e38` (variante A, layout fidèle).
2. **Kling 3.0** (`kling3_0`, mode pro, 5 s, sound off, start_image = job
   ci-dessus) : anime le still — micro-mouvements de mains, écran figé,
   geste de pointage en fin de clip. Job :
   `ad4fc56b-0c44-4a18-b888-37017d199e78`. (MiniMax H3 tenté en parallèle :
   failed, non facturé.)

Prompt vidéo clé : « the app interface on the screen stays perfectly
frozen, sharp and unchanged — no scrolling, no text morphing, no flicker ;
camera locked ». L'insert POV plein cadre qui suit montre la vraie capture
(`orage.mp4` à 3,5 s) — raccord de contenu, pas de timecode.

Autres clips repérés de la même série (même couple, même étalonnage) pour le
film complet : 43152 (forêt, 20 s), 43150 (révélation du pic, 10 s), 43148
(marche sentier), 43158 (gros plan forêt), 43155 (vue haute), 43161
(contemplation vallée). Fenêtres à dérusher au moment du plan V14.
