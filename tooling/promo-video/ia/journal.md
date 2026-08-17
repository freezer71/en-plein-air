# Journal de fabrication IA — V13 « On les suit »

Modèles : images `nano_banana_pro` (2 crédits/2k) · vidéo `cinematic_studio_video_v2`
(7,5 crédits/5 s std) · joker `seedance_2_5` (32,5) · upscale ByteDance (fps 30, preset aigc).
Règle : itérer sur l'IMAGE, jamais sur la vidéo. Duo jamais en gros plan visage.

## 2026-08-17 — Task 2 : fiche + images-clés (gate 1)

Solde avant : 1 204,85 crédits (plan Plus). Coût total de la phase : 16 crédits.

### Fiche personnages — `fiche-duo.png`
- Prompt : « Character reference sheet, two hikers standing side by side, full body,
  photorealistic. Left: a woman in her early thirties, dark hair in a low bun, burnt-orange
  softshell hiking jacket, charcoal hiking pants, forest-green 38-liter backpack. Right:
  a man in his mid-thirties, short brown hair, light stubble, sage-green technical fleece,
  navy hiking pants, rust-orange 45-liter backpack. Both wear trail running shoes. Neutral
  light grey background, soft even daylight, sharp detail, no text, no watermark. »
  (3:4, 2k, count 2 → 4 crédits)
- Variante A `0091d098-46c8-43e6-b4cb-80f275015a70` : RETENUE (propre, tenues conformes).
- Variante B `19fc61d0-2d80-4761-b731-eae7ef4261bf` : rejetée — logos de marque parasites
  (poitrine polaire + pantalon).

### Images-clés (9:16, 2k, référence = job fiche A, préfixe « Same two hikers as the
reference image. ») — 6 × 2 crédits, prompts complets dans le plan (Task 2, step 3)
- `duo.png` — `76be6f17-1f04-45e0-868f-fd0acf631b83` : RETENUE. Montagne d'évocation
  (silhouette volcanique type Rainier, assumée par le spec). Écarts mineurs : écran du
  téléphone légèrement visible (demandé invisible), logo fantaisie sur sac homme.
- `sac.png` — `1988a721-802a-4504-aad4-a18be9a1fe56` : RETENUE. Carte topo + gourde,
  lumière chaude, aucun visage.
- `montee.png` — `625089b3-4095-4fda-bda4-b40ac0323c66` : RETENUE. Cadence, vallée
  ouverte, tenues cohérentes.
- `signature.png` — `89b54ee5-6dfd-4464-aef0-9af2a8931b11` : RETENUE. Téléphone droit,
  écran éteint face caméra ~1/3 de hauteur — idéal pour l'incrustation. Main gantée
  (gant vert, non demandé mais plausible) ; randonneurs figurants en fond.
- `ciel.png` — `d036ef8d-6b90-4dc6-93b5-4597009e3173` : RETENUE. Ciel très dramatique,
  rideaux de pluie au loin, duo arrêté face à face.
- `sommet.png` — `475fae3b-f77f-403c-9a37-166150625a3a` : RETENUE. Cairn doré, bâtons
  levés, mer de nuages. Logos fantaisie discrets sur les sacs.

Note transverse : incident « Out of credits » transitoire sur 3 des 6 soumissions du
premier batch (course sur réservations simultanées) — re-soumission immédiate OK, aucune
facturation fantôme constatée (décompte cohérent : 1 204,85 → 1 188,85).

GATE 1 : planche contact présentée à l'utilisateur — VALIDÉE (« go », 2026-08-17).

## 2026-08-17 — Task 3 : animation + upscale 30 fps

Coûts mesurés : 3 s = 3 cr · 4 s = 4 cr · 5 s = 7,5 cr · **upscale ByteDance ≈ 0,1 cr/clip**
(mesuré au delta de solde, très sous le seuil d'alerte de 10). Total T3 ≈ 53 crédits.

Vague 1 (7 clips Cinema Studio std 9:16, sound off) — 41 crédits :
- foret `0a61bc64` (text-to-video, action/speedup) : RETENU 1re passe — sortie de forêt
  sur pic rocheux acéré (différent du volcan du plan duo — évocation assumée, coupe franche).
- duo `6dfdb3cb` (start_image, spectacle) : REJETÉ — dès ~1,8 s la femme lève le téléphone
  écran vers caméra avec une FAUSSE UI visible (interdit) ; fenêtre 2,5 s intenable.
- sac `7292862e` (intimate/speedup) : RETENU — mains vives, gourde saisie.
- montee `56a7dd86` (action/speedup) : RETENU — poussière aux pas, très dynamique.
- signature `74e2ec02` (intimate) : RETENU — téléphone droit et stable, écran plein cadre ;
  reflets sur l'écran en fin de clip SANS IMPORTANCE (l'incrustation UI est opaque).
- ciel `e54a09ae` (suspense) : RETENU — rideau de pluie qui approche, duo qui se tourne.
- sommet `710b6919` (spectacle/impact) : REJETÉ — la caméra s'élève trop vite, cairn hors
  cadre dès 3,0 s, duo coupé en bas à 3,5 s.

Retakes (11,5 crédits) :
- duo `e939ed5b` (prompt durci : « phone stays down at her hip, never raised ») : RETENU —
  téléphone bas sur toute la fenêtre 0→2,5 s.
- sommet `14e8b366` (speedramp impact→auto, « camera rises very slowly, cairn stays fully
  visible ») : RETENU — cairn + duo entiers jusqu'à 3,4 s+.

Upscales ByteDance ×7 (1080p, fps 30, preset aigc) → normalisation ffmpeg
(`-an -c:v libx264 -crf 16 -pix_fmt yuv420p -r 30`) → `public/ia/<id>.mp4` :
1080×1938 (foret 1080×1920), 30/1, 0 piste audio, durées 5/4/3/5/4/5/5 s (marge ≥ 0,3 s
sur chaque plan, cut 15 s compris). Mouvement vérifié sur les fichiers COMMITÉS par
paires de frames (PSNR début/fin 9,6-14,3 dB). Poids : 60 Mo.
