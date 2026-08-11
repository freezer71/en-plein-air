import { getLength, getPointAtLength } from "@remotion/paths";
import { spring } from "remotion";
import { ARCHIVO, FRAUNCES } from "../fontes";
import { Randonneur } from "../personnage/Randonneuse";
import { claque, CLAQUE, deroule, LOURD, Onde, poser, REBOND, TAMPON } from "../physique";
import { CLAIR, type Palette } from "../theme";
import { Icone } from "./icones";

/**
 * Panneaux features — ports Remotion des mini-interfaces de
 * apps/web/src/components/landing-illustrations.tsx : hors-ligne, météo,
 * bivouac, étapes, GPX. Mêmes contenus (chaînes validées de la landing),
 * couleurs par palette pour vivre en clair comme en encre.
 *
 * Tous reçoivent `frame`/`fps` et animent AVEC POIDS (physique.tsx) :
 * les lignes claquent, les cartes tombent, les coches se tamponnent.
 * Pensés à ~440 px de large, à mettre à l'échelle par transform.
 */

export const LARGEUR_PANNEAU = 440;

function Carte({
  pal,
  children,
  largeur = LARGEUR_PANNEAU,
}: {
  pal: Palette;
  children: React.ReactNode;
  largeur?: number;
}) {
  return (
    <div
      style={{
        width: largeur,
        borderRadius: 24,
        border: `1px solid ${pal.contour}`,
        backgroundColor: pal.paper,
        padding: 22,
        display: "flex",
        flexDirection: "column",
        gap: 12,
        fontFamily: ARCHIVO,
        color: pal.ink,
        boxShadow: "0 10px 30px rgba(0,0,0,0.10)",
      }}>
      {children}
    </div>
  );
}

/** Barres de signal barrées ; `barre` (0→1) dessine la rayure blaze. */
export function IconeSansSignal({
  taille = 20,
  pal = CLAIR,
  barre = 1,
}: {
  taille?: number;
  pal?: Palette;
  barre?: number;
}) {
  return (
    <svg viewBox="0 0 24 24" width={taille} height={taille} style={{ flexShrink: 0 }} aria-hidden>
      <g fill={pal.inkFaint}>
        <rect x="3" y="14" width="3" height="6" rx="1" />
        <rect x="8" y="11" width="3" height="9" rx="1" />
        <rect x="13" y="8" width="3" height="12" rx="1" opacity="0.55" />
        <rect x="18" y="5" width="3" height="15" rx="1" opacity="0.3" />
      </g>
      <path
        d="M 4 20 L 20 4"
        stroke={pal.blaze}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeDasharray={23}
        strokeDashoffset={23 * (1 - Math.max(0, Math.min(1, barre)))}
      />
    </svg>
  );
}

/**
 * Le duo qui MARCHE SUR un profil altimétrique — le dénivelé devient leur
 * terrain (l'interaction UI/personnages signature de la vidéo).
 * `cheminD` en coordonnées viewBox, rendu en preserveAspectRatio="none" :
 * x se mappe en %, y en px de la hauteur rendue.
 */
export function MarcheursSurProfil({
  cheminD,
  viewW,
  viewH,
  hauteurSvgPx,
  progression,
  taille = 32,
}: {
  cheminD: string;
  viewW: number;
  viewH: number;
  hauteurSvgPx: number;
  progression: number;
  taille?: number;
}) {
  const p = Math.max(0, Math.min(1, progression));
  if (p <= 0.001) return null;
  const longueur = getLength(cheminD);
  const pt = getPointAtLength(cheminD, p * longueur) ?? { x: 0, y: viewH };
  return (
    <div
      style={{
        position: "absolute",
        left: `${(pt.x / viewW) * 100}%`,
        top: (pt.y / viewH) * hauteurSvgPx + 1,
        transform: "translate(-50%, -100%)",
        display: "flex",
        alignItems: "flex-end",
      }}>
      <Randonneur qui="homme" pose="marche" hauteur={taille} dephasage={12} />
      <div style={{ marginLeft: -taille * 0.24 }}>
        <Randonneur qui="femme" pose="marche" hauteur={taille * 0.93} />
      </div>
    </div>
  );
}

/** Tracé du profil sparkline (partagé avec les marcheurs). */
export const CHEMIN_SPARKLINE =
  "M 0 38 C 30 32 52 18 80 22 C 104 25 122 10 150 14 C 176 18 196 6 220 12";

/** Profil altimétrique compact (sparkline), avec avancement de dessin. */
export function Sparkline({
  pal = CLAIR,
  hauteur = 48,
  dessin = 1,
}: {
  pal?: Palette;
  hauteur?: number;
  dessin?: number;
}) {
  const ligne = CHEMIN_SPARKLINE;
  return (
    <svg
      viewBox="0 0 220 48"
      preserveAspectRatio="none"
      style={{ width: "100%", height: hauteur, display: "block" }}
      aria-hidden>
      <path d={`${ligne} L 220 48 L 0 48 Z`} fill={pal.inkFaint} fillOpacity={0.18 * dessin} />
      <path
        d={ligne}
        fill="none"
        stroke={pal.inkSoft}
        strokeWidth={1.6}
        strokeDasharray={300}
        strokeDashoffset={300 * (1 - dessin)}
      />
    </svg>
  );
}

/**
 * CH4 — la fiche sentier hors ligne. Les lignes claquent en cascade ; à
 * `coupure`, LE moment du chapitre : la bannière « Hors ligne » CLAQUE
 * plein cadre (échelle 1,55 → tassement) pendant que la rayure du signal
 * se raye — la scène parente secoue la caméra au même instant.
 */
export const PanneauOffline: React.FC<{
  pal?: Palette;
  frame: number;
  fps: number;
  /** Frame locale de la coupure réseau. */
  coupure?: number;
  /** 0→1 : le duo gravit le profil altimétrique (dénivelé = terrain). */
  marche?: number;
}> = ({ pal = CLAIR, frame, fps, coupure = 30, marche }) => {
  const l = (i: number) => poser(claque(frame, fps, 4 + i * 6));
  const slam = spring({ frame: frame - coupure, fps, config: CLAQUE });
  const barre = spring({ frame: frame - coupure - 3, fps, config: TAMPON });
  return (
    <Carte pal={pal}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 12,
          ...l(0),
        }}>
        <span style={{ fontFamily: FRAUNCES, fontSize: 24, fontWeight: 600 }}>
          Grand Balcon Sud
        </span>
        <span
          style={{
            borderRadius: 6,
            backgroundColor: pal.paperSunken,
            color: pal.inkSoft,
            padding: "3px 8px",
            fontSize: 14,
            fontWeight: 700,
            letterSpacing: "0.04em",
          }}>
          RW16
        </span>
      </div>
      {/* Emplacement réservé dès le départ (aucun saut de mise en page) :
          la bannière n'existe pas… puis CLAQUE à la coupure. */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          borderRadius: 12,
          backgroundColor: pal.blazeSoft,
          padding: "9px 12px",
          fontSize: 15,
          fontWeight: 600,
          opacity: slam > 0.02 ? Math.min(1, slam * 1.6) : 0,
          transform: `scale(${1.55 - 0.55 * slam})`,
          boxShadow: `0 0 0 ${Math.max(0, (1 - slam) * 14)}px ${pal.blazeSoft}55`,
        }}>
        <IconeSansSignal taille={18} pal={pal} barre={barre} />
        Hors ligne — données enregistrées il y a 2 h
      </div>
      {/* CHIFFRES GÉANTS : les stats arrivent en couvrant l'écran (échelle
          6,5 — elles débordent de la carte) puis atterrissent lourdement
          dans leur ligne. */}
      {(() => {
        const stat = spring({ frame: frame - 10, fps, config: LOURD });
        return (
          <div
            style={{
              fontSize: 17,
              fontWeight: 600,
              color: pal.ink,
              opacity: Math.min(1, stat * 1.8),
              transform: `scale(${1 + (1 - stat) * 5.5})`,
              transformOrigin: "50% 50%",
              whiteSpace: "nowrap",
            }}>
            12,4 km · +860 m · 4 h 50
          </div>
        );
      })()}
      <div style={l(2)}>
        <div style={{ position: "relative" }}>
          <Sparkline pal={pal} dessin={deroule(frame, 14, 40)} />
          {marche !== undefined ? (
            <MarcheursSurProfil
              cheminD={CHEMIN_SPARKLINE}
              viewW={220}
              viewH={48}
              hauteurSvgPx={48}
              progression={marche}
              taille={34}
            />
          ) : null}
        </div>
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 7,
          fontSize: 14.5,
          color: pal.inkSoft,
          ...l(3),
        }}>
        <Icone nom="eau" taille={16} couleur={pal.inkSoft} />
        3 points d'eau
        <span>·</span>
        <Icone nom="tente" taille={16} couleur={pal.inkSoft} />
        2 aires de bivouac
      </div>
    </Carte>
  );
};

/** Averse miniature qui tombe en boucle à côté de l'icône orage. */
const PluieMini: React.FC<{ pal: Palette; frame: number }> = ({ pal, frame }) => (
  <svg viewBox="0 0 22 18" width={20} height={16} aria-hidden style={{ flexShrink: 0 }}>
    {[0, 1, 2].map((i) => {
      const y = (frame * 1.7 + i * 6.5) % 15;
      return (
        <line
          key={i}
          x1={4 + i * 7}
          y1={y}
          x2={3 + i * 7}
          y2={y + 4}
          stroke={pal.inkSoft}
          strokeWidth={1.6}
          strokeLinecap="round"
          opacity={0.7 * (1 - y / 15)}
        />
      );
    })}
  </svg>
);

/**
 * CH5 — les fenêtres météo. Les trois cartes-jours TOMBENT du haut avec
 * gravité (rebond + rotation qui se pose) ; à `allumage`, la fenêtre
 * idéale BONDIT (ressort + onde de choc) et repousse physiquement les
 * deux autres. Il pleut en boucle sur la carte orage.
 */
export const PanneauMeteo: React.FC<{
  pal?: Palette;
  frame: number;
  fps: number;
  /** Frame locale où la fenêtre idéale s'allume. */
  allumage?: number;
}> = ({ pal = CLAIR, frame, fps, allumage = 62 }) => {
  const lignes = [
    { texte: "Vendredi — Correct", icone: "peu-nuageux" as const, ideal: false },
    { texte: "Samedi — Idéal", icone: "soleil" as const, ideal: true },
    { texte: "Dimanche — Orage", icone: "orage" as const, ideal: false },
  ];
  const bond = spring({ frame: frame - allumage, fps, config: CLAQUE });
  const chaud = Math.max(0, Math.min(1, bond * 1.15));
  return (
    <Carte pal={pal}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          padding: "0 2px",
          ...poser(claque(frame, fps, 3)),
        }}>
        <span
          style={{
            fontSize: 13,
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.14em",
            color: pal.inkFaint,
          }}>
          Quand partir
        </span>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: 13.5,
            color: pal.inkSoft,
          }}>
          <Icone nom="coucher-soleil" taille={14} couleur={pal.inkSoft} />
          Coucher du soleil à 21 h 12
        </span>
      </div>
      {lignes.map(({ texte, icone, ideal }, i) => {
        const chute = spring({ frame: frame - 10 - i * 9, fps, config: REBOND });
        const pousse = ideal ? 0 : chaud * 5;
        return (
          <div
            key={texte}
            style={{
              position: "relative",
              display: "flex",
              alignItems: "center",
              gap: 12,
              borderRadius: 14,
              border: `${1 + (ideal ? chaud : 0)}px solid ${
                ideal && chaud > 0.5 ? pal.blaze : pal.contour
              }`,
              backgroundColor: pal.paperRaised,
              padding: "10px 14px",
              fontSize: 16.5,
              fontWeight: ideal ? 700 : 400,
              color: ideal ? pal.ink : pal.inkSoft,
              opacity: Math.min(1, chute * 2) * (ideal ? 1 : 1 - chaud * 0.3),
              transform: `translateY(${(1 - chute) * -110 + pousse}px) rotate(${
                (1 - chute) * (i % 2 ? 3.5 : -3.5)
              }deg) scale(${ideal ? 1 + Math.max(0, bond) * 0.06 : 1})`,
            }}>
            {ideal ? (
              <Onde
                frame={frame}
                depart={allumage}
                couleur={pal.blaze}
                taille={LARGEUR_PANNEAU * 1.3}
                epaisseur={4}
              />
            ) : null}
            <Icone nom={icone} taille={22} couleur={ideal ? pal.blaze : pal.inkSoft} />
            <span style={{ flex: 1 }}>{texte}</span>
            {icone === "orage" && chute > 0.55 ? <PluieMini pal={pal} frame={frame} /> : null}
            <span
              style={{
                width: 10,
                height: 10,
                borderRadius: "50%",
                backgroundColor: ideal ? "#2e7d46" : i === 2 ? pal.blaze : "#b26a00",
                opacity: 0.85,
              }}
            />
          </div>
        );
      })}
      <div
        style={{
          borderRadius: 12,
          border: `1.5px dashed ${pal.inkFaint}`,
          padding: "8px 12px",
          textAlign: "center",
          fontSize: 14.5,
          color: pal.inkSoft,
          ...poser(claque(frame, fps, 38)),
        }}>
        Départ avant 11 h 20 pour finir de jour
      </div>
      <div
        style={{
          fontSize: 11.5,
          color: pal.inkFaint,
          textAlign: "center",
          ...poser(claque(frame, fps, 46)),
        }}>
        Prévisions Météo-France AROME & ARPEGE, corrigées de l'altitude
      </div>
    </Carte>
  );
};

/**
 * CH6 — le spot de bivouac et sa fiche. Les spots surgissent avec rebond,
 * le spot sélectionné claque avec une onde, la fiche TOMBE du haut et se
 * pose (gravité + rotation qui s'annule).
 */
export const PanneauBivouac: React.FC<{
  pal?: Palette;
  frame: number;
  fps: number;
}> = ({ pal = CLAIR, frame, fps }) => {
  const trace = deroule(frame, 2, 40);
  const fiche = spring({ frame: frame - 56, fps, config: REBOND });
  const elu = spring({ frame: frame - 44, fps, config: CLAQUE });
  return (
    <div
      style={{
        position: "relative",
        width: LARGEUR_PANNEAU,
        height: 300,
        fontFamily: ARCHIVO,
      }}>
      <svg
        viewBox="0 0 440 300"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
        aria-hidden>
        {/* Tracé qui se dessine */}
        <path
          d="M 18 258 C 100 218, 154 240, 220 190 S 352 112, 424 74"
          fill="none"
          stroke={pal.trace}
          strokeWidth={4.5}
          strokeLinecap="round"
          strokeDasharray={520}
          strokeDashoffset={520 * (1 - trace)}
        />
        <circle cx={18} cy={258} r={6} fill={pal.ink} />
        <circle cx={424} cy={74} r={6} fill={pal.paper} stroke={pal.trace} strokeWidth={2.5} />
      </svg>
      {/* Spots suggérés — surgissent avec rebond */}
      {(
        [
          { left: 96, top: 224, depart: 24 },
          { left: 352, top: 106, depart: 33 },
        ] as const
      ).map(({ left, top, depart }) => {
        const p = spring({ frame: frame - depart, fps, config: REBOND });
        return (
          <span
            key={left}
            style={{
              position: "absolute",
              left,
              top,
              width: 36,
              height: 36,
              transform: `translate(-50%,-50%) scale(${p})`,
              display: "grid",
              placeItems: "center",
              borderRadius: "50%",
              border: `1px solid ${pal.contour}`,
              backgroundColor: pal.paperRaised,
            }}>
            <Icone nom="tente" taille={17} couleur={pal.ink} />
          </span>
        );
      })}
      {/* Spot sélectionné — claque avec onde de choc */}
      <span
        style={{
          position: "absolute",
          left: 220,
          top: 190,
          width: 42,
          height: 42,
          transform: `translate(-50%,-50%) scale(${elu})`,
          display: "grid",
          placeItems: "center",
          borderRadius: "50%",
          border: `2.5px solid ${pal.blaze}`,
          backgroundColor: pal.paperRaised,
        }}>
        <Onde frame={frame} depart={46} couleur={pal.blaze} taille={190} epaisseur={3} />
        <Icone nom="tente" taille={20} couleur={pal.blaze} />
      </span>
      {/* Fiche du spot — tombe et se pose */}
      <div
        style={{
          position: "absolute",
          right: 4,
          top: 172,
          width: 190,
          borderRadius: 14,
          border: `1px solid ${pal.contour}`,
          backgroundColor: pal.paper,
          padding: 13,
          boxShadow: "0 10px 26px rgba(0,0,0,0.14)",
          opacity: Math.min(1, fiche * 2),
          transform: `translateY(${(1 - fiche) * -70}px) rotate(${(1 - fiche) * 3}deg)`,
          color: pal.ink,
        }}>
        <p style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>Spot de bivouac</p>
        <div
          style={{
            marginTop: 8,
            display: "flex",
            flexDirection: "column",
            gap: 6,
            fontSize: 13.5,
            color: pal.inkSoft,
          }}>
          <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <svg viewBox="0 0 20 20" width={15} height={15} aria-hidden>
              <path
                d="M 2 16 L 18 16 L 18 7 Z"
                fill="none"
                stroke={pal.inkSoft}
                strokeWidth={1.6}
                strokeLinejoin="round"
              />
            </svg>
            Pente 4 %
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Icone nom="eau" taille={14} couleur={pal.inkSoft} />
            Eau à 180 m
          </span>
        </div>
      </div>
    </div>
  );
};

/** Tracé du profil des étapes (partagé avec les marcheurs). */
const CHEMIN_ETAPES =
  "M 0 60 C 40 46 70 28 105 32 C 132 35 152 18 182 22 C 216 27 242 10 268 16 C 292 21 306 38 320 34";

/** CH7a — étapes multi-jours : le profil se dessine, les drapeaux
 * rebondissent, les lignes d'étapes claquent depuis la droite. */
export const PanneauEtapes: React.FC<{
  pal?: Palette;
  frame: number;
  fps: number;
  /** 0→1 : le duo gravit le profil des trois jours. */
  marche?: number;
}> = ({ pal = CLAIR, frame, fps, marche }) => {
  const etapes = [
    "12,1 km · 5 h 05 · bivouac",
    "11,8 km · 4 h 50 · bivouac",
    "12,6 km · 5 h 15 · arrivée",
  ];
  const dessin = deroule(frame, 4, 30);
  return (
    <Carte pal={pal}>
      <span
        style={{
          fontSize: 13,
          fontWeight: 700,
          textTransform: "uppercase",
          letterSpacing: "0.14em",
          color: pal.inkFaint,
          ...poser(claque(frame, fps, 2)),
        }}>
        Trois jours, découpés pour vous
      </span>
      <div style={{ position: "relative" }}>
        <svg
          viewBox="0 0 320 72"
          preserveAspectRatio="none"
          style={{ width: "100%", height: 62, display: "block" }}
          aria-hidden>
          <path
            d={`${CHEMIN_ETAPES} L 320 72 L 0 72 Z`}
            fill={pal.inkFaint}
            fillOpacity={0.18 * dessin}
          />
          <path
            d={CHEMIN_ETAPES}
            fill="none"
            stroke={pal.inkSoft}
            strokeWidth={1.8}
            strokeDasharray={420}
            strokeDashoffset={420 * (1 - dessin)}
          />
          {(
            [
              [105, 32],
              [218, 26],
            ] as const
          ).map(([x, y], i) => (
            <g
              key={x}
              transform={`translate(${x} ${y}) scale(${spring({
                frame: frame - 18 - i * 10,
                fps,
                config: REBOND,
              })})`}>
              <circle r={10} fill={pal.paperRaised} stroke={pal.contour} strokeWidth={1.5} />
              <path
                d="M -4.5 3 L 0 -4 L 4.5 3 Z"
                fill={pal.blazeSoft}
                stroke={pal.blaze}
                strokeWidth={1.4}
                strokeLinejoin="round"
              />
            </g>
          ))}
        </svg>
        {marche !== undefined ? (
          <MarcheursSurProfil
            cheminD={CHEMIN_ETAPES}
            viewW={320}
            viewH={72}
            hauteurSvgPx={62}
            progression={marche}
            taille={36}
          />
        ) : null}
      </div>
      {etapes.map((texte, i) => {
        const r = claque(frame, fps, 20 + i * 9);
        return (
          <div
            key={texte}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              borderRadius: 14,
              border: `1px solid ${pal.contour}`,
              backgroundColor: pal.paperRaised,
              padding: "8px 13px",
              opacity: Math.min(1, r * 1.7),
              transform: `translateX(${(1 - r) * 70}px)`,
            }}>
            <span
              style={{
                borderRadius: 8,
                backgroundColor: pal.ink,
                color: pal.paper,
                padding: "3px 9px",
                fontSize: 13,
                fontWeight: 700,
              }}>
              Étape {i + 1}
            </span>
            <span style={{ flex: 1, fontSize: 14.5, color: pal.inkSoft }}>{texte}</span>
            <Icone nom={i < 2 ? "tente" : "arrivee"} taille={16} couleur={pal.inkSoft} />
          </div>
        );
      })}
    </Carte>
  );
};

/** CH7b — la checklist du sac : chaque coche est un COUP DE TAMPON
 * (grosse échelle qui s'enfonce, rotation qui se pose, halo blaze). */
export const PanneauChecklist: React.FC<{
  pal?: Palette;
  frame: number;
  fps: number;
}> = ({ pal = CLAIR, frame, fps }) => {
  const items = [
    "Doudoune — il fera sous 5 °C",
    "Provisions : ~750 g / pers / jour",
    "Housse de pluie — averses possibles",
    "Lampe frontale + batterie",
  ];
  return (
    <Carte pal={pal}>
      <div style={{ display: "flex", alignItems: "center", gap: 9, ...poser(claque(frame, fps, 2)) }}>
        <Icone nom="sac" taille={20} couleur={pal.ink} />
        <span
          style={{
            fontSize: 13,
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.14em",
            color: pal.inkFaint,
          }}>
          Checklist du sac
        </span>
      </div>
      {items.map((texte, i) => {
        const r = claque(frame, fps, 6 + i * 9);
        const tampon = spring({ frame: frame - 15 - i * 9, fps, config: TAMPON });
        return (
          <div
            key={texte}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 11,
              fontSize: 15.5,
              opacity: Math.min(1, r * 1.7),
              transform: `translateY(${(1 - r) * 24}px)`,
            }}>
            <span
              style={{
                width: 22,
                height: 22,
                borderRadius: 7,
                border: `1.6px solid ${tampon > 0.4 ? pal.blaze : pal.contour}`,
                backgroundColor: tampon > 0.4 ? pal.blazeSoft : pal.paperRaised,
                boxShadow:
                  tampon > 0.02 && tampon < 1
                    ? `0 0 0 ${Math.max(0, (1 - tampon) * 10)}px ${pal.blazeSoft}66`
                    : "none",
                display: "grid",
                placeItems: "center",
              }}>
              {tampon > 0.02 ? (
                <span
                  style={{
                    display: "grid",
                    placeItems: "center",
                    opacity: Math.min(1, tampon * 2),
                    transform: `scale(${2.6 - 1.6 * tampon}) rotate(${(1 - tampon) * -20}deg)`,
                  }}>
                  <Icone nom="coche" taille={13} couleur={pal.blaze} />
                </span>
              ) : null}
            </span>
            {texte}
          </div>
        );
      })}
    </Carte>
  );
};

/** CH7c — l'import GPX : le fichier TOMBE du haut du cadre avec gravité,
 * la flèche se trace, la fiche calculée se soulève et se pose. */
export const PanneauGpx: React.FC<{
  pal?: Palette;
  frame: number;
  fps: number;
}> = ({ pal = CLAIR, frame, fps }) => {
  const chutePilule = spring({ frame: frame - 4, fps, config: REBOND });
  const fleche = deroule(frame, 18, 32);
  const carte = spring({ frame: frame - 22, fps, config: LOURD });
  const dessin = deroule(frame, 30, 52);
  return (
    <div
      style={{
        width: LARGEUR_PANNEAU,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 10,
        fontFamily: ARCHIVO,
        color: CLAIR.ink,
      }}>
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          borderRadius: 999,
          border: `1px solid ${pal.contour}`,
          backgroundColor: pal.paper,
          padding: "8px 16px",
          fontSize: 15.5,
          fontWeight: 600,
          opacity: Math.min(1, chutePilule * 2.2),
          transform: `translateY(${(1 - chutePilule) * -160}px) rotate(${
            (1 - chutePilule) * -5
          }deg)`,
          color: pal.ink,
        }}>
        <Icone nom="document" taille={16} couleur={pal.ink} />
        ma-trace.gpx
      </span>
      <svg viewBox="0 0 24 30" width={22} height={27} aria-hidden>
        <path
          d="M 12 1 V 19"
          stroke={pal.inkFaint}
          strokeWidth={2}
          strokeLinecap="round"
          strokeDasharray="1 5"
          strokeDashoffset={0}
          opacity={fleche}
        />
        <path
          d="M 5.5 20 L 12 27 L 18.5 20"
          fill="none"
          stroke={pal.inkFaint}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={20}
          strokeDashoffset={20 * (1 - fleche)}
        />
      </svg>
      <div
        style={{
          width: "100%",
          borderRadius: 18,
          border: `1px solid ${pal.contour}`,
          backgroundColor: pal.paper,
          padding: 16,
          display: "flex",
          flexDirection: "column",
          gap: 9,
          opacity: Math.min(1, carte * 1.6),
          transform: `translateY(${(1 - carte) * 60}px)`,
          boxShadow: "0 10px 30px rgba(0,0,0,0.10)",
          color: pal.ink,
        }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontFamily: FRAUNCES, fontSize: 19, fontWeight: 600 }}>
            Boucle des crêtes
          </span>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              borderRadius: 999,
              backgroundColor: pal.paperSunken,
              padding: "3px 10px",
              fontSize: 12.5,
              fontWeight: 500,
              color: pal.inkSoft,
            }}>
            <Icone nom="cadenas" taille={12} couleur={pal.inkSoft} />
            Privée
          </span>
        </div>
        {(() => {
          const stat = spring({ frame: frame - 32, fps, config: LOURD });
          return (
            <span
              style={{
                fontSize: 14.5,
                color: pal.inkSoft,
                opacity: Math.min(1, stat * 1.8),
                transform: `scale(${1 + (1 - stat) * 4.5})`,
                transformOrigin: "50% 50%",
                whiteSpace: "nowrap",
                display: "inline-block",
              }}>
              9,8 km · +540 m · 3 h 40 — calculés pour vous
            </span>
          );
        })()}
        <Sparkline pal={pal} hauteur={40} dessin={dessin} />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 7,
            fontSize: 13.5,
            color: pal.inkSoft,
          }}>
          <Icone nom="tente" taille={14} couleur={pal.inkSoft} />
          2 spots détectés
          <span>·</span>
          <Icone nom="eau" taille={14} couleur={pal.inkSoft} />
          1 point d'eau
        </div>
      </div>
    </div>
  );
};
