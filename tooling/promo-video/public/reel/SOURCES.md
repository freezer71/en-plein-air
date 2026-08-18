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

L'écran du téléphone (noir dans le rush) reçoit la vraie UI par transform
rigide dans `ExtraitV14.tsx` (`ECRAN_CLES`, clés calées sur stills rendus).

Autres clips repérés de la même série (même couple, même étalonnage) pour le
film complet : 43152 (forêt, 20 s), 43150 (révélation du pic, 10 s), 43148
(marche sentier), 43158 (gros plan forêt), 43155 (vue haute), 43161
(contemplation vallée). Fenêtres à dérusher au moment du plan V14.
