# Vidéo promo V12 — « Une rando, six stations » (design)

Date : 2026-08-14. Statut : validé section par section en brainstorming.

## Contexte et diagnostic

Deux concepts 100 % motion design ont été rejetés par l'utilisateur :
- **V9/V10 « UI plein cadre »** (UI recomposée en React, ~15 itérations puis rejet global) ;
- **V11 « Carte vivante »** (un seul vol de caméra au-dessus d'une carte dessinée, rejetée au gate des aperçus — rythme/mise en scène, DA, éditorial).

Diagnostic acté (les quatre à la fois) : trop plat/schématique, produit invisible, rythme
monotone, trop porté par le texte.

**Pivot fondateur de la V12** : la règle « jamais de coque, jamais de capture » est morte.
La V12 montre **la vraie app en captures d'écran réelles**, dans un **iPhone 3D grammaire
keynote**, posé sur l'univers papier de la marque. Reste du cadre inchangé : motion design
Remotion, **sans voix**, français, zéro emoji, palette papier/encre/blaze, Fraunces/Archivo.

## Structure — 6 stations, 30 s (900 frames à 30 fps)

Coupes franches calées sur la musique, plans inégaux exprès. Une seule plongée dans
l'écran : à l'orage. Le rythme est le propos (réponse au « rythme monotone ») :
ample → staccato → posé → climax tenu → respiration → final.

| # | Station | Durée | Contenu (écran = capture réelle) | Légende |
|---|---------|-------|----------------------------------|---------|
| 1 | L'appel | 3,5 s | Le papier se dessine, le téléphone glisse en scène ; l'app s'ouvre sur la carte de Chamonix. Wordmark dès la frame 0. | « La montagne, sans réseau ni hasard. » |
| 2 | Préparer — montage éclair | 6 s | 4 micro-coupes de ~1,5 s calées sur le beat : carte des sentiers explorée → filtres durée/dénivelé appliqués → checklist de sac qui se coche → pack hors-ligne qui se télécharge. Le téléphone change légèrement d'angle à chaque micro-coupe. | « 4 000 sentiers, déjà sur le terrain. » (tenue sur les 4 coupes) |
| 3 | Guider | 4,5 s | Téléphone à plat vu de haut, guidage GPS réel : le puck avance sur le tracé blaze (position simulée en mouvement). | « Le tracé vous suit, pas l'inverse. » |
| 4 | L'orage — climax | 7 s | La lumière du papier se voile, badge hors-ligne ; la caméra **plonge dans l'écran** : vigilance météo plein cadre, secousse calée sur le tonnerre. | « Météo montagne. Consultable hors ligne. » |
| 5 | Bivouac | 5 s | Coupe franche en sortie de plongée, lumière du soir doré ; l'UI réelle montre la zone bivouac autorisée. | « Bivouac : les zones autorisées. » + caveat écran « dès 19 h · réglementation locale à vérifier » |
| 6 | CTA | 4 s | Le téléphone se redresse face caméra, wordmark, badge, action, mentions. Dernière frame stable. | voir Éditorial |

**Cut 15 s (450 frames)** : stations 1 (écourtée) + 4 + 6.

## Système visuel & technique

- **Fond « papier vivant »** (univers A choisi contre « studio nuit » et « ambiances ») :
  papier chaud de la marque, grandes courbes de niveau en filigrane qui dérivent très
  lentement (jamais figées). La lumière suit le récit par touches — voile gris à l'orage,
  doré au bivouac — sans changer d'univers.
- **iPhone 3D en CSS pur** : `perspective` + `rotateX/Y/Z` animés par `useCurrentFrame`,
  pas de three.js. Coque encre dessinée en div/SVG (Dynamic Island, liseré, reflet fixe),
  ombres portées douces en box-shadow étagés (**pas de `filter` CSS**, règle DA).
- **Écran = capture réelle** en `<OffthreadVideo>`, rognée au borderRadius de la coque.
  Un clip par station, un par micro-coupe du montage éclair.
- **Mouvement** : chaque coupe franche change franchement l'angle du téléphone (grammaire
  keynote) ; à l'intérieur d'un plan, dérive lente d'angle — rien n'est jamais statique.
- **Une seule plongée dans l'écran** (station 4) : la caméra pousse jusqu'à ce que la
  capture passe plein cadre, secousse au tonnerre, puis coupe franche vers le bivouac.
- **Wordmark dès la frame 0** (leçon V11 : vignette de feed brandée).

## Pipeline de captures réelles

- **Source** : dev build `app.koumalabs.enpleinair` sur simulateur iOS, pointé sur
  l'**API de prod** (`EXPO_PUBLIC_API_URL=https://api.enpleinair.koumalabs.org/v1`,
  compte de démo, lecture seule). Repli : stack local (`make db-up` + `make api`).
- **Mise en scène** : position simulée Chamonix (`xcrun simctl location booted set
  45.94,6.80`) ; pour Guider, `simctl location start` avec waypoints le long du tracé
  réel à vitesse de marche. Barre de statut identique sur tous les clips
  (`simctl status_bar override` : 9:41, batterie pleine, pas d'opérateur).
- **Enregistrement** : `xcrun simctl io booted recordVideo` (h264, résolution native),
  gestes à la main ; scripter en Maestro seulement si les retakes se répètent.
- **Stockage** : `tooling/promo-video/public/captures/*.mp4`, **commités** (le rendu
  Remotion en dépend), clips courts de 5-10 s.
- **Orage** : la vigilance dépend de la vraie météo du jour — si le ciel est calme,
  forcer l'état d'alerte via les données de démo ou rejouer en local (les deux options
  restent ouvertes au tournage).

## Rythme & audio

- **Musique** : piste Mixkit 288 (validée) conservée telle quelle, -18 LUFS. Coupes
  franches sur ses temps forts, micro-coupes du montage éclair sur des temps rapprochés.
- **SFX** (grammaire V11 conservée) : thump discret à chaque coupe (léger sur les
  micro-coupes), riser + tonnerre + grondement à l'orage (pic du film, ~-3 dB), nappe
  de pluie sous la musique, claque + onde au badge CTA, accent doux à l'apparition de
  « 4 000 sentiers ».
- **Mécanique** : `durees.ts` refondu autour des STATIONS (montage principal + cut 15 s),
  `reperes()` reste la source unique de synchro ; `scripts/mixage.mjs` dérive les timings
  → `mix.m4a` + `mix-15.m4a`, un seul `<Audio>` par composition. `npm run mix` après tout
  changement de durées.

## Éditorial

Une seule légende discrète à la fois (Archivo, encre douce, bas de cadre dans les safe
zones 9:16 — rien au-dessus de height×0,075 ni sous height×0,845), fondu doux ; wordmark
« En Plein Air » (Fraunces) discret en haut de cadre dès la frame 0. Sans voix, zéro emoji.

Légendes stations 1-5 : voir le tableau Structure. Station 6 (CTA), verbatims garde-fous :
- Badge : « Gratuite sur iOS — bientôt sur Android » (pas de date Android, pas de
  « gratuit pour toujours »).
- Action : « Téléchargez-la avant votre prochaine rando. »
- Mentions : « Météo-France AROME & ARPEGE · OpenStreetMap · Plan IGN Géoplateforme ·
  Norme DIN 33466 / Vallée de Chamonix — zone pilote · Bivouac : réglementation locale
  à vérifier sur place. »

## Production & vérification

- **Compositions** : `Promo-9x16` (1080×1920, 900 f), `Promo-16x9` (1920×1080 — téléphone
  portrait, papier élargi, légendes recalées), `Promo-15s-9x16` (450 f), 30 fps.
- **Code** : branche `promo-video-v12` depuis `main` (la branche V11 reste intacte, non
  fusionnée). `durees.ts` refondu (STATIONS), `src/stations/` (une scène par station),
  `src/telephone/` (coque CSS 3D + écran-capture réutilisables) ; infra audio et légendes
  existante reprise. Projet npm autonome hors workspace pnpm, comme avant.
- **Vérification** : `npx tsc --noEmit` + tests colocalisés sur les timings ; grep
  garde-fous (zéro emoji, verbatims éditoriaux) ; **aperçus `--scale 0.5 --crf 23` des
  3 compositions → GATE validation utilisateur → seulement alors rendus finaux
  `--crf 16`**. Jamais de `git push` sans accord explicite.
- **Après validation finale** : mise à jour de la section « Vidéo promo » de CLAUDE.md
  et de la mémoire `promo-video-workflow`.

## Hors périmètre

- Toute VO / voix off (acté deux fois : la vidéo est sans voix).
- Bumper, formats supplémentaires, version Android.
- Réutilisation du monde carte V11 (la carte n'apparaît que dans l'écran du téléphone,
  via les captures réelles).
