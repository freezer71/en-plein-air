# Production V15 « La nuit gagnée »

Scénario validé le 18/08/2026 (artifact « La nuit gagnée »). Full IA, duo
consistant — pipeline Higgsfield : Nano Banana Pro (images-clés, références
personnages) puis Kling 3.0 pro (animation, écran figé). Gates : 0 bible,
1 planche d'images-clés, 2 plans animés, 3 aperçus montés.

## Bible (gate 0 — validée)

| Réf | Job/Media ID | Contenu |
| --- | --- | --- |
| ELLE | job `9b30bf5b-758c-45b4-a557-c42c18237e43` | Fiche split-screen : bonnet bordeaux, doudoune gris clair, pantalon charcoal, boots marron lacets rouges, sac kaki-bordeaux + matelas |
| LUI | job `5c5e105c-190f-4963-a20c-fb00e5c433e4` | Fiche split-screen : casquette olive, softshell vert forêt, ocre au col, pantalon gris pierre, sac kaki + bâtons de tente |
| DUO test | job `42229a6b-74e9-4da8-a052-641dde57493f` | Duo recomposé, mélèzes à l'aube — réutilisé comme image-clé du plan 2 |
| UI carte | media `069c8808-5a81-4370-aecc-97ee57cd8e5a` | Frame de `captures/prep-carte.mp4` à 2,0 s (carte Chamonix + légende bivouac) |
| UI orage | media `0b698030-f549-45ae-8ed6-3b4ff6b3b2be` | Frame de `captures/orage.mp4` à 1,7 s (météo sur place, courbe orage) |

Style commun (bible lumière, dans chaque prompt) : « cinematic film still,
vertical, shot on 35mm film with subtle grain, photorealistic, unretouched,
no digital smoothing » + régime par acte : aube dorée froide (1-4), signe
avant-orage (5), plombé dramatique (6-8), couchant sous les nuages (9),
nuit bleue / lueur tente + orage lointain (10), matin doré lavé (11).

## Images-clés (gate 1 — validées)

Batch du 18/08/2026, nano_banana_pro 2k 9:16. Retake plan 11 (raccord
tente sable avec le plan 10, une seule tente) : job final
`93d889bd-a84c-462f-8392-0612f897a496` (v1 dédoublée rejetée :
`51f46c3c-3034-4ef1-b6b5-4a0a5882f8c4`). Observation notée au gate :
direction de marche ambiguë au plan 9 (à trancher par l'animation).

| Plan | Job ID |
| --- | --- |
| 1 · Aube au départ | `8257fcdd-e0ae-4f9f-a0db-9be8f07d9214` |
| 2 · La forêt | = DUO test (gate 0) |
| 3 · Consultation carte (UI réelle) | `371ce2ba-4838-40e5-81f1-deb936de801f` |
| 4 · La révélation | `fa7bfcdf-4a07-48a4-8e6e-001457b6b865` |
| 5 · Crête, premier signe | `69f61e17-ce2f-4129-a286-b983be9197ca` |
| 6 · Le ciel tourne (lui seul) | `44ab0069-d71e-437e-bd61-c3c43f47ed52` |
| 7 · L'alerte (UI réelle) | `a5e57695-e9a7-4785-a150-32daff9f92bf` |
| 8 · La décision | `a5078800-167a-4d73-8c38-becc0ac326d0` |
| 9 · Redescente au couchant | `14541315-dded-4307-b5ca-c7ba2c23ce11` |
| 10 · La nuit gagnée | `e30b34d5-db78-4542-93ad-80e7827d7e7b` |
| 11 · Le réveil | `9f258b9d-45bd-4080-8670-e412b68a82bb` |

Plan 12 = CTA : StationCta existante (Remotion), pas d'image IA.

## Animation (gate 2 — validée)

Batch du 18/08/2026, kling3_0 mode pro, 5 s, sound off, 9:16,
start_image = image-clé du plan (preset « IN THE DARK » décliné,
`declined_preset_id: 24bae836-2c4a-48e0-89b6-49fcc0b21612`) :

| Plan | Job vidéo |
| --- | --- |
| 1 | `3d132091-a5d5-464c-ab46-675f6972a0d5` |
| 2 | `8adf5855-0143-4a2f-b506-7ea673f0e137` |
| 3 | `0f2734a8-8405-4d8d-888e-94e59243c456` |
| 4 | `883876f3-56ce-496d-a9b3-49772787b3b8` |
| 5 | `5611ec3c-f1bd-466a-9e0e-931edb5c9798` |
| 6 | `c1d90796-1a44-4bcc-a504-b65cd0740119` |
| 7 | `efd0b905-7906-42cb-abb3-7c160c1a7bdc` |
| 8 | `e0355196-4c0a-4207-bcd8-7f92674cce2f` |
| 9 | `b42d9007-c49a-431f-b24b-22ec2501ea6a` |
| 10 | `f04ff918-1af9-49ed-be17-86784a52abdb` |
| 11 | `11292864-bf5b-4ed4-b6b4-331b8fdb5355` |

## Montage Remotion (gate 3 — aperçus livrés, en attente de validation)

Zéro crédit : tout se joue dans Remotion. Masters téléchargés dans
`public/reel-v15/plan-01.mp4 … plan-11.mp4` (1076×1928, 24 fps, 5,04 s,
gitignorés — retéléchargeables par les job_ids ci-dessus).

- `src/durees.ts` : `PLANS_V15` (12 plans, 1 170 frames = 39 s),
  `POV_V15 = 60` (bascule des inserts UI internes à planNuit et meteo).
- `src/PromoV15.tsx` : composition autonome — masters en cover, fenêtres
  de lecture `DEPUIS_S` choisies sur les gestes du gate 2, inserts POV =
  vraies captures (`prep-carte.mp4`, `orage.mp4`), lignes éditoriales
  Fraunces sur scrim, caveat bivouac sur le plan nuit, wordmark
  d'ouverture, CTA V13 réutilisé (`PlanCta`), habillage 16:9 = volet
  9:16 centré + CTA natif plein cadre.
- `scripts/mixage-v15.mjs` → `public/audio/mix-v15.m4a` : musique
  loudnorm -18 calée pour que le pic (42,8 s) tombe sur « Le ciel
  tourne », 17 SFX aux frames de `PLANS_V15`.
- Compositions `V15-9x16` et `V15-16x9` dans `src/Root.tsx`.

## Coûts

Solde départ V15 : 1 135,48 cr. Bible ~6 cr. Images-clés ~37 cr (retakes
comprises). Animation ~96 cr (11 × kling3_0 pro 5 s). Total ~139 cr,
solde ~996. Montage : 0 cr.
