# Vidéo promo V11 — « La carte qui voit »

**Date** : 11 août 2026
**Statut** : design validé (direction et scénario choisis par l'utilisateur le 11 août)
**Remplace** : V10.2 « UI plein cadre » (`tooling/promo-video`), jugée insuffisante
en DA, scénario et mise en scène.

## Décisions actées

- **Direction artistique** : « carte vivante » — tout le film est la carte de
  l'app (choix utilisateur, option recommandée).
- **Scénario** : « une rando, un orage » — récit à enjeu en trois actes
  (choix utilisateur, option recommandée).
- Sans voix off (décision antérieure maintenue), lignes éditoriales à l'écran.
- Formats conservés : ~42 s en 9:16 et 16:9, cut 15 s en 9:16 seul.

## 1. Direction artistique — carto topo premium

Carte topographique stylisée recréée en SVG/React — **aucune tuile réseau**,
rendu déterministe — inspirée de l'identité carto de l'app (OpenFreeMap
liberty / Plan IGN) :

- Papier `#fffdf6` légèrement teinté ; courbes de niveau fines sépia ;
  ombrage de relief au gradient (jamais de `filter` CSS sous la caméra) ;
  forêts en aplats verts désaturés, glaciers bleutés, lacs, rivières.
- Toponymes réels en Archivo italique (Chamonix-Mont-Blanc, La Flégère,
  Lac Blanc…), rose des vents et échelle discrètes.
- **Le blaze `#c0331b` est réservé au sentier** : le fil rouge du film
  devient littéral (plus de voile blaze plein écran).
- La carte vit avec l'heure : aube froide → papier plein jour → gris plombé
  sous l'orage → or du soir → nuit encre avec halos.
- **Zéro personnage, zéro cartoon.** Le protagoniste est le puck de guidage
  (rond blanc, liseré blaze, flèche). L'UI de l'app n'apparaît plus en
  panneaux plein cadre : **overlays ancrés à la carte** (pilules de stats,
  chip météo, fiche bivouac compacte) — la carte reste toujours visible.
- Typo et pictos inchangés : Fraunces (display) + Archivo (body), registre
  `UI_ICONS`, zéro emoji.

## 2. Scénario — trois actes (~42 s, 30 fps, ~1 260 frames)

### Acte 1 — La promesse (0–10 s)

Plein cadre papier : les courbes de niveau se dessinent (déroulé), le
toponyme « Chamonix-Mont-Blanc » se pose, wordmark discret, accroche
« La montagne appelle. ». Le sentier blaze se trace depuis le départ
(thump par tronçon), pilules de stats (12,4 km · 890 m D+ · T3), le profil
altimétrique se soulève du tracé, les étapes se plantent. Le puck s'élance :
la flèche suit les lacets — ligne éditoriale « Une flèche qui suit le
sentier, jamais le vol d'oiseau. » (kicker Guidage GPS).

### Acte 2 — La menace (10–27 s)

Crescendo en deux temps :

1. **Hors ligne (10–14 s)** — les barres réseau s'éteignent, badge
   « Hors ligne » posé, la carte reste entière et nette — ligne « Le réseau
   s'arrête. Pas votre randonnée. ».
2. **L'orage (14–21 s)** — la caméra s'élève au niveau du massif, l'heure
   plombe, les cellules AROME entrent par l'ouest en nappes hachurées
   translucides (lueurs d'éclairs dans les nuages, jamais au sol), chip
   ancrée au sommet « Orage 16 h · AROME ». Le tracé restant passe en
   pointillés sous la nappe — ligne « La météo du sentier, pas celle de la
   vallée. ».
3. **La riposte (21–27 s)** — une variante d'itinéraire se trace vers un
   replat ; la zone bivouac autorisée s'ombre en vert doux, le marqueur
   tente se plante, fiche compacte avec caveat réglementaire à l'écran.
   La pluie hachure l'ouest de la carte mais le puck est posé au bivouac,
   halo chaud, soir doré — ligne « Des emplacements suggérés, pas devinés. ».

Ton : sobre. La carte « voit » l'orage avant le ciel ; on n'est jamais dans
le sauvetage ni la mise en danger (pas d'éclair au sol, pas de dramatisation
du risque, aucune promesse de sécurité).

### Acte 3 — La preuve (27–42 s)

Nuit apaisée, l'orage sort à l'est, halo du bivouac. **Grand dézoom
continu** : la boucle rapetisse, les tracés voisins s'allument un à un, le
massif, les Alpes, puis la France entière en topo minimale où **4 000
sentiers s'allument par vagues** (Alpes, Pyrénées, Vosges, Jura, Massif
central, Corse) — carton « 4 000 sentiers, déjà sur le terrain. » (4 045 en
prod, arrondi conservateur). CTA final sur la France estompée : badge
« Gratuite sur iOS — bientôt sur Android », « Téléchargez-la avant votre
prochaine rando. », mentions zone pilote Chamonix + attributions
(Météo-France AROME/ARPEGE · OSM · Plan IGN · DIN 33466).

### Périmètre fonctionnel (choix assumé)

Le récit couvre guidage, hors-ligne, météo d'altitude et bivouac. Les
fonctionnalités « bonus » de la V10 (multi-jours, checklist, import GPX)
**sortent du film** : elles diluaient le récit en catalogue — exactement ce
que la V11 corrige. (Le profil et les étapes de l'acte 1 suggèrent le
multi-jours sans le nommer.)

### Cut 15 s (9:16)

Mêmes actes compressés : promesse ~4 s → orage + riposte ~6 s → dézoom
France + CTA ~5 s. Pas de hors-ligne dans le cut.

## 3. Mise en scène

**Un seul vol de caméra** : travelling avant le long du sentier → élévation
pendant l'orage → redescente au bivouac → grand dézoom final. Plus de
cartons encre ni de coupes franches : les transitions sont des
**accélérations de vol** avec secousse d'atterrissage. Le vocabulaire
physique validé est conservé tel quel (`physique.tsx` : CLAQUE / LOURD /
REBOND / TAMPON, `poser()`, `secousse()`, `Onde`).

## 4. Texte à l'écran

Sans voix. Lignes éditoriales existantes conservées (kickers + pictos),
ancrées au vol ; safe zones 9:16 déjà réglées (bottom 0,155 / kicker 0,075).
Garde-fous inchangés : zone pilote Chamonix, caveat bivouac à l'écran, pas
de date Android (« bientôt »), zéro emoji, chiffres revérifiés, attributions
complètes au CTA.

## 5. Audio

Musique inchangée (-18 LUFS, entrée retenue sur l'ouverture). SFX recalés
sur le nouveau scénario : thumps sur les tracés qui se dessinent, clics UI,
riser + **tonnerre sourd** (boom.wav pitché/allongé) à l'arrivée de l'orage,
**pluie synthétisée** (bruit filtré ffmpeg, même approche que le boom),
grillons au bivouac, boom doux sur « 4 000 ». Beats centralisés dans
`durees.ts` (principe `beatsAube` généralisé par chapitre), consommés par
les scènes ET `scripts/mixage.mjs`.

## 6. Architecture technique

- **Gardé** : structure du projet npm autonome, `durees.ts` (nouvelles défs
  de chapitres), `physique.tsx`, `fontes.ts`, `ui/icones.tsx`,
  `cartons/LigneEditoriale.tsx` (ancrage ajusté), `scripts/mixage.mjs`
  (retimé), `Root.tsx`/`PromoVideo.tsx` (3 compositions : Promo-9x16,
  Promo-16x9, Promo-15s-9x16).
- **Nouveau** : `src/carte/` —
  - `Papier`, `Courbes`, `Relief`, `Toponymes` (le fond topo) ;
  - `Sentier` (tracé animable par déroulé, variantes), `Puck` ;
  - `Meteo` (cellules AROME animées), `ZoneBivouac` (ombrage + marqueur) ;
  - `France` (carte minimale du dézoom + 4 000 points par vagues) ;
  - `CameraCarte` (vol continu par étapes — étend `camera/Camera`).
  - Scènes remplacées par 3 actes : `src/scenes/A1Promesse.tsx`,
    `A2Menace.tsx`, `A3Preuve.tsx` (+ CTA intégré à l'acte 3).
- **Supprimé** : `S1…S9`, `nature/`, `personnage/`, `ui/Panneaux.tsx`,
  `ui/PhoneGuidage.tsx`. (`camera/Camera` est conservé : `CameraCarte`
  l'étend.)
- **Avant de raser** : committer l'état V10.2 courant (trace git), puis
  construire la V11 par-dessus.
- Vérification : typecheck + mixes + stills aux moments clés + aperçus
  `--scale 0.5 --crf 23` validés par l'utilisateur AVANT tout rendu final
  `--crf 16` (processus établi).
