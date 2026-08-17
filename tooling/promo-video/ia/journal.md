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

GATE 1 : planche contact présentée à l'utilisateur — EN ATTENTE de validation.
