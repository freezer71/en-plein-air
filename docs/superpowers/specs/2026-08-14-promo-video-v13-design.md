# Vidéo promo V13 — « On les suit » (design)

Date : 2026-08-14. Statut : validé section par section en brainstorming.

## Contexte et diagnostic

La V12 « Une rando, six stations » (captures réelles dans un iPhone 3D CSS sur fond
papier) a été rejetée au gate des aperçus : « pas intéressant, pas de contenu ». C'est le
troisième rejet (V9/V10, V11, V12) et il invalide le motion design comme langage principal :
l'utilisateur veut du **concret** — une caméra qui traverse la forêt, découvre une montagne,
des randonneurs qu'on suit pendant leur trip, l'app vue en train de les aider réellement.

**Pivot fondateur de la V13** : les plans d'ambiance et de personnages sont des **prises de
vues générées par IA (Higgsfield)**, validées par un clip test (FPV forêt → révélation du
massif, Cinema Studio) jugé convaincant par l'utilisateur — avec la consigne « un peu plus
d'entrain et d'énergie ». L'UI réelle de l'app reste la preuve, en alternance.

Reste du cadre inchangé : assemblage Remotion, **sans voix**, français, zéro emoji,
Fraunces/Archivo, palette papier/encre/blaze pour tout l'habillage.

## Décisions actées en brainstorming

- **UI dans le film** : alternance plans IA ↔ inserts UI plein cadre (captures réelles V12
  réutilisées) + **un seul plan signature composité** (le dénivelé en temps réel dans le
  téléphone tenu).
- **Gabarit** : 30 s (900 frames à 30 fps), 9:16 principal + 16:9 d'habillage + cut 15 s.
- **Climax** : orage compact au 2/3 (l'app alerte hors ligne, le duo adapte, éclaircie).
- **Musique** : nouvelle piste Mixkit énergique (présélection 2-3, tranchée à l'écoute) —
  la 288 est abandonnée avec son caractère contemplatif.
- **Enveloppe** : ~250 crédits Higgsfield, stratégie « itérer sur l'image, pas sur la vidéo ».

## Structure — 10 plans, 30 s (900 frames à 30 fps)

Types : **[IA]** plan généré Higgsfield · **[UI]** capture réelle plein cadre (clips V12
commités dans `public/captures/`) · **[SIG]** plan signature composité.

| # | Frames | Durée | Type | Contenu | Légende |
|---|--------|-------|------|---------|---------|
| 1 | 0–105 | 3,5 s | IA | FPV forêt → révélation de la montagne (clip test refait, plus rapide, speed-ramp franc). Wordmark dès la frame 0. | « La montagne, sans réseau ni hasard. » |
| 2 | 105–180 | 2,5 s | IA | Le duo découvert sur le sentier, téléphone en main, regard vers le sommet. | — |
| 3 | 180–225 | 1,5 s | IA | Flashback éclair : mains qui bouclent le sac la veille, gestes rapides. | — |
| 4 | 225–315 | 3 s | UI | Montage éclair préparation (captures V12 : carte → filtres → checklist → pack hors-ligne). | « 4 000 sentiers, déjà sur le terrain. » |
| 5 | 315–420 | 3,5 s | IA | La montée, énergique : caméra portée qui suit le duo en cadence, paysage qui s'ouvre. | — |
| 6 | 420–510 | 3 s | SIG | **Plan signature** : téléphone tenu en main en pleine montée, UI réelle du guidage incrustée, le dénivelé grimpe. | « Le dénivelé, en temps réel. » |
| 7 | 510–615 | 3,5 s | IA | Le ciel se charge derrière eux, le vent se lève, le duo s'arrête. | — |
| 8 | 615–690 | 2,5 s | UI | Vigilance météo plein cadre (capture orage V12), secousse au tonnerre. | « Météo montagne. Consultable hors ligne. » |
| 9 | 690–795 | 3,5 s | IA | Éclaircie — le duo débouche au sommet dans la lumière dorée, geste de victoire. | — |
| 10 | 795–900 | 3,5 s | UI | CTA : wordmark, badge, action, mentions. Dernière frame stable. | voir Éditorial |

**Cut 15 s (450 frames)** : appel 75 f (plan 1 écourté) + duo 60 f + signature 105 f +
orage 90 f + CTA 120 f.

Conséquence éditoriale assumée : **le bivouac sort du récit** (et son caveat avec lui) ;
les zones bivouac restent un argument App Store, pas un plan du film.

## Fabrication des plans IA

Principe économique central : **on ne regénère jamais une vidéo pour corriger un cadrage**.
Chaque plan avec personnages part d'une **image-clé** validée avant animation.

- **Fiche personnages** : le duo établi une fois en 2-3 images de référence
  (tenues distinctives, veste couleur blaze en rappel DA, sacs). Règle héritée des V9-V12
  et qui protège la cohérence IA : **toujours en plan large, de dos ou de trois quarts,
  jamais de gros plan visage**.
- **Images-clés de plans** : nano_banana_pro (2 crédits, 2k) avec les références
  personnages ; retakes au stade image (2 crédits) jusqu'à validation.
- **Animation** : Cinema Studio (`cinematic_studio_video_v2`) en image-to-video
  (`start_image`, 7,5 crédits / 5 s en std 720p). `genre: action|spectacle`,
  `speedramp: speedup|impact` sur les plans 1, 5 et 9, `sound: off` partout (le film a son
  propre mix). Prompts en anglais (meilleure adhérence des modèles).
- **Joker Seedance** (`seedance_2_5`, 32,5 crédits) : réservé à 1-2 plans si Cinema Studio
  ne tient pas un plan exigeant (le plan signature, typiquement).
- **Qualité de sortie** : itérations en 720p std ; les seuls plans retenus passent par
  `upscale_video` ByteDance (cible 1080p+, **fps 30**) — un seul passage règle la
  résolution ET la conversion 24→30 fps attendue par Remotion. L'upscale n'a pas de
  préflight de coût : mesuré sur le premier plan retenu, budgété avec marge.
- **La montagne** : évocation alpine assumée, guidée par image de référence. L'ancrage
  Chamonix est porté par l'UI réelle et les mentions, pas par la géologie des plans IA.

**Budget prévisionnel (~250 crédits)** : fiche personnages + images-clés avec retakes ≈ 25 ·
7 plans vidéo × ~2 essais × 7,5 ≈ 105 · joker Seedance ≈ 40 · upscales ≈ 35 · marge ≈ 45.
Solde au moment du design : 2,35 crédits — **recharge utilisateur requise avant toute
génération de production**.

## Assemblage Remotion

- **Branche `promo-video-v13` créée depuis `promo-video-v12` (a098298)** — elle hérite des
  captures réelles (`public/captures/`), de `Legende.tsx`, de l'écran CTA, du fond papier
  vivant et de l'infra audio. `main` reste la cible de fusion finale.
- Clips IA retenus commités dans `public/ia/*.mp4` (le rendu en dépend), muets, 30 fps.
- `src/durees.ts` refondu : `PLANS` (10 plans, 900 f) + `PLANS_15` (450 f), `reperes()`
  reste la source unique de synchro (coupes, légendes, SFX).
- **Inserts UI** : captures réelles quasi plein cadre en 9:16 (1080×2348 rognée), posées
  sur le fond papier vivant.
- **16:9 = habillage du master vertical** : le 9:16 centré sur le fond papier vivant,
  légendes recalées dans les marges. Pas de génération native 16:9 (aurait doublé le
  budget vidéo).
- **Plan signature** : le clip IA est généré avec « écran éteint, téléphone tenu stable » ;
  la capture guidage réelle est incrustée par transformations animées à la main
  (~90 frames). **Repli défini d'avance** : si le plan généré bouge trop pour être calé,
  le plan 6 bascule en insert UI classique — le film reste entier.
- Règles DA inchangées : pas de `filter` CSS, pas de `Math.random()`/`Date.now()`, tout
  dérive de `useCurrentFrame`, zéro emoji (registre `UI_ICONS` uniquement).

## Audio

- **Musique** : présélection de 2-3 pistes Mixkit énergiques (percussions, build-up net
  pour l'orage, résolution au sommet), tranchée par l'utilisateur à l'écoute avant le mix.
  -18 LUFS, un seul `<Audio>` par composition.
- **SFX** (grammaire conservée) : thump aux coupes, accent à « 4 000 sentiers », riser +
  tonnerre + nappe de pluie à l'orage, claque + onde au badge CTA. Nouveaux : ambiance
  forêt (oiseaux) à l'ouverture, souffle/pas sur la montée.
- `scripts/mixage.mjs` re-dérive tous les timings de `reperes()` → `mix.m4a` + `mix-15.m4a`.
  `npm run mix` après tout changement de durées.

## Éditorial

Une seule légende à la fois (Archivo, encre douce, safe zones 9:16 : rien au-dessus de
height×0,075 ni sous height×0,845), wordmark « En Plein Air » (Fraunces) dès la frame 0.
Sans voix, zéro emoji.

Légendes (verbatims) : voir le tableau Structure. Station CTA :
- Badge : « Gratuite sur iOS — bientôt sur Android » (pas de date Android, pas de
  « gratuit pour toujours »).
- Action : « Téléchargez-la avant votre prochaine rando. »
- Mentions : « Météo-France AROME & ARPEGE · OpenStreetMap · Plan IGN Géoplateforme ·
  Norme DIN 33466 / Vallée de Chamonix — zone pilote · Séquences paysages générées
  par IA. »

Le caveat bivouac disparaît avec le bivouac (plus montré). La mention « Séquences paysages
générées par IA » est un nouveau garde-fou : les plateformes (Meta, TikTok) exigent le
signalement du contenu IA réaliste — il est assumé dans la vidéo elle-même, et le flag
« contenu généré par IA » devra aussi être coché à la publication.

## Production & vérification

- **Compositions** : `Promo-9x16` (1080×1920, 900 f), `Promo-16x9` (1920×1080, habillage),
  `Promo-15s-9x16` (450 f), 30 fps.
- **Deux gates utilisateur, dans l'ordre** :
  1. **Gate images-clés** : planche contact des images-clés validée AVANT toute animation
     (c'est là que les crédits vidéo s'engagent) ;
  2. **Gate aperçus** : `--scale 0.5 --crf 23` des 3 compositions → feu vert explicite →
     seulement alors rendus finaux `--crf 16`.
- Vérification : `npx tsc --noEmit` + tests colocalisés sur les timings ; grep garde-fous
  (zéro emoji, verbatims) ; contrôle du mouvement par PAIRES de frames (jamais un still
  isolé) ; jamais de `git push` sans accord explicite.
- **Après validation finale** : mise à jour de la section « Vidéo promo » de CLAUDE.md et
  de la mémoire `promo-video-workflow`.

## Hors périmètre

- Toute VO / voix off (acté trois fois : la vidéo est sans voix).
- Le bivouac dans le récit (reste dans l'app et l'App Store).
- 16:9 natif généré, bumper, formats supplémentaires, version Android.
- Gros plans visage des personnages (cohérence IA non garantie).
