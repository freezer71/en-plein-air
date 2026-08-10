import { getLength, getPointAtLength } from "@remotion/paths";
import { ARCHIVO, FRAUNCES } from "../fontes";
import { Randonneur } from "../personnage/Randonneuse";
import { CLAIR, type Palette } from "../theme";
import { Icone } from "./icones";

/**
 * Panneaux features — ports Remotion des mini-interfaces de
 * apps/web/src/components/landing-illustrations.tsx : hors-ligne, météo,
 * bivouac, étapes, GPX. Mêmes contenus (chaînes validées de la landing),
 * couleurs par palette pour vivre en clair comme en encre.
 * Tous sont pensés à ~440 px de large, à mettre à l'échelle par transform.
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

/** Barres de signal barrées : le réseau n'est plus là. */
export function IconeSansSignal({ taille = 20, pal = CLAIR }: { taille?: number; pal?: Palette }) {
  return (
    <svg viewBox="0 0 24 24" width={taille} height={taille} style={{ flexShrink: 0 }} aria-hidden>
      <g fill={pal.inkFaint}>
        <rect x="3" y="14" width="3" height="6" rx="1" />
        <rect x="8" y="11" width="3" height="9" rx="1" />
        <rect x="13" y="8" width="3" height="12" rx="1" opacity="0.55" />
        <rect x="18" y="5" width="3" height="15" rx="1" opacity="0.3" />
      </g>
      <path d="M 4 20 L 20 4" stroke={pal.blaze} strokeWidth="2.4" strokeLinecap="round" />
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

/** CH4 — la fiche sentier hors ligne (port d'OfflineIllustration). */
export const PanneauOffline: React.FC<{
  pal?: Palette;
  /** 0→1 : entrée en cascade des lignes. */
  entree?: number;
  /** 0→1 : le duo gravit le profil altimétrique (dénivelé = terrain). */
  marche?: number;
}> = ({ pal = CLAIR, entree = 1, marche }) => {
  const ligne = (i: number): React.CSSProperties => {
    const p = Math.max(0, Math.min(1, entree * 5 - i));
    return {
      opacity: p,
      transform: `translateY(${(1 - p) * 14}px)`,
    };
  };
  return (
    <Carte pal={pal}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 12,
          ...ligne(0),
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
          ...ligne(1),
        }}>
        <IconeSansSignal taille={18} pal={pal} />
        Hors ligne — données enregistrées il y a 2 h
      </div>
      <div style={{ fontSize: 17, color: pal.inkSoft, ...ligne(2) }}>
        12,4 km · +860 m · 4 h 50
      </div>
      <div style={ligne(3)}>
        <div style={{ position: "relative" }}>
          <Sparkline pal={pal} dessin={Math.max(0, Math.min(1, entree * 2 - 0.7))} />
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
          ...ligne(4),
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

/** CH5 — les fenêtres météo (port de WeatherIllustration). */
export const PanneauMeteo: React.FC<{
  pal?: Palette;
  entree?: number;
  /** 0→1 : la bonne fenêtre s'allume. */
  allumage?: number;
}> = ({ pal = CLAIR, entree = 1, allumage = 1 }) => {
  const lignes = [
    { texte: "Vendredi — Correct", icone: "peu-nuageux" as const, ideal: false },
    { texte: "Samedi — Idéal", icone: "soleil" as const, ideal: true },
    { texte: "Dimanche — Orage", icone: "orage" as const, ideal: false },
  ];
  const ligne = (i: number): React.CSSProperties => {
    const p = Math.max(0, Math.min(1, entree * 5 - i));
    return { opacity: p, transform: `translateX(${(1 - p) * 26}px)` };
  };
  return (
    <Carte pal={pal}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          padding: "0 2px",
          ...ligne(0),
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
        const chaud = ideal ? allumage : 0;
        return (
          <div
            key={texte}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              borderRadius: 14,
              border: `${1 + chaud}px solid ${
                chaud > 0.5 ? pal.blaze : pal.contour
              }`,
              backgroundColor: pal.paperRaised,
              padding: "10px 14px",
              fontSize: 16.5,
              fontWeight: ideal ? 700 : 400,
              color: ideal ? pal.ink : pal.inkSoft,
              transform: `scale(${1 + chaud * 0.03}) ${
                (ligne(i + 1).transform as string) ?? ""
              }`,
              opacity: ligne(i + 1).opacity,
            }}>
            <Icone nom={icone} taille={22} couleur={ideal ? pal.blaze : pal.inkSoft} />
            <span style={{ flex: 1 }}>{texte}</span>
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
          ...ligne(4),
        }}>
        Départ avant 11 h 20 pour finir de jour
      </div>
      <div
        style={{
          fontSize: 11.5,
          color: pal.inkFaint,
          textAlign: "center",
          ...ligne(5),
        }}>
        Prévisions Météo-France AROME & ARPEGE, corrigées de l'altitude
      </div>
    </Carte>
  );
};

/** CH6 — le spot de bivouac et sa fiche (port de BivouacIllustration). */
export const PanneauBivouac: React.FC<{
  pal?: Palette;
  entree?: number;
  /** 0→1 : la fiche du spot sélectionné s'ouvre. */
  fiche?: number;
}> = ({ pal = CLAIR, entree = 1, fiche = 1 }) => {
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
          strokeDashoffset={520 * (1 - Math.min(1, entree * 1.6))}
        />
        <circle cx={18} cy={258} r={6} fill={pal.ink} />
        <circle cx={424} cy={74} r={6} fill={pal.paper} stroke={pal.trace} strokeWidth={2.5} />
      </svg>
      {/* Spots suggérés */}
      {(
        [
          { left: 96, top: 224, delai: 1 },
          { left: 352, top: 106, delai: 2 },
        ] as const
      ).map(({ left, top, delai }) => {
        const p = Math.max(0, Math.min(1, entree * 4 - delai));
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
      {/* Spot sélectionné */}
      <span
        style={{
          position: "absolute",
          left: 220,
          top: 190,
          width: 42,
          height: 42,
          transform: `translate(-50%,-50%) scale(${Math.max(0, Math.min(1, entree * 4 - 2.6))})`,
          display: "grid",
          placeItems: "center",
          borderRadius: "50%",
          border: `2.5px solid ${pal.blaze}`,
          backgroundColor: pal.paperRaised,
        }}>
        <Icone nom="tente" taille={20} couleur={pal.blaze} />
      </span>
      {/* Fiche du spot */}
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
          opacity: fiche,
          transform: `translateY(${(1 - fiche) * 16}px) scale(${0.9 + fiche * 0.1})`,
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

/** CH7a — étapes multi-jours (port de PlanIllustration). */
export const PanneauEtapes: React.FC<{
  pal?: Palette;
  entree?: number;
  /** 0→1 : le duo gravit le profil des trois jours. */
  marche?: number;
}> = ({ pal = CLAIR, entree = 1, marche }) => {
  const etapes = [
    "12,1 km · 5 h 05 · bivouac",
    "11,8 km · 4 h 50 · bivouac",
    "12,6 km · 5 h 15 · arrivée",
  ];
  return (
    <Carte pal={pal}>
      <span
        style={{
          fontSize: 13,
          fontWeight: 700,
          textTransform: "uppercase",
          letterSpacing: "0.14em",
          color: pal.inkFaint,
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
            fillOpacity={0.18}
          />
          <path d={CHEMIN_ETAPES} fill="none" stroke={pal.inkSoft} strokeWidth={1.8} />
          {(
            [
              [105, 32],
              [218, 26],
            ] as const
          ).map(([x, y], i) => (
            <g
              key={x}
              transform={`translate(${x} ${y}) scale(${Math.max(0, Math.min(1, entree * 4 - 1 - i))})`}>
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
        const p = Math.max(0, Math.min(1, entree * 4 - i * 0.8));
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
              opacity: p,
              transform: `translateX(${(1 - p) * 30}px)`,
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

/** CH7b — la checklist du sac, générée toute seule. */
export const PanneauChecklist: React.FC<{ pal?: Palette; entree?: number }> = ({
  pal = CLAIR,
  entree = 1,
}) => {
  const items = [
    "Doudoune — il fera sous 5 °C",
    "Provisions : ~750 g / pers / jour",
    "Housse de pluie — averses possibles",
    "Lampe frontale + batterie",
  ];
  return (
    <Carte pal={pal}>
      <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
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
        const p = Math.max(0, Math.min(1, entree * 5 - i * 0.9));
        const coche = Math.max(0, Math.min(1, entree * 5 - i * 0.9 - 0.5));
        return (
          <div
            key={texte}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 11,
              fontSize: 15.5,
              opacity: p,
              transform: `translateY(${(1 - p) * 10}px)`,
            }}>
            <span
              style={{
                width: 22,
                height: 22,
                borderRadius: 7,
                border: `1.6px solid ${coche > 0.5 ? pal.blaze : pal.contour}`,
                backgroundColor: coche > 0.5 ? pal.blazeSoft : pal.paperRaised,
                display: "grid",
                placeItems: "center",
              }}>
              {coche > 0.5 ? <Icone nom="coche" taille={13} couleur={pal.blaze} /> : null}
            </span>
            {texte}
          </div>
        );
      })}
    </Carte>
  );
};

/** CH7c — l'import GPX (port de GpxIllustration, condensé). */
export const PanneauGpx: React.FC<{ pal?: Palette; entree?: number }> = ({
  pal = CLAIR,
  entree = 1,
}) => {
  const p1 = Math.max(0, Math.min(1, entree * 3));
  const p2 = Math.max(0, Math.min(1, entree * 3 - 0.8));
  const p3 = Math.max(0, Math.min(1, entree * 3 - 1.5));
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
          opacity: p1,
          transform: `translateY(${(1 - p1) * -14}px)`,
          color: pal.ink,
        }}>
        <Icone nom="document" taille={16} couleur={pal.ink} />
        ma-trace.gpx
      </span>
      <svg viewBox="0 0 24 30" width={22} height={27} aria-hidden style={{ opacity: p2 }}>
        <path
          d="M 12 1 V 19"
          stroke={pal.inkFaint}
          strokeWidth={2}
          strokeLinecap="round"
          strokeDasharray="1 5"
        />
        <path
          d="M 5.5 20 L 12 27 L 18.5 20"
          fill="none"
          stroke={pal.inkFaint}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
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
          opacity: p3,
          transform: `translateY(${(1 - p3) * 18}px)`,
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
        <span style={{ fontSize: 14.5, color: pal.inkSoft }}>
          9,8 km · +540 m · 3 h 40 — calculés pour vous
        </span>
        <Sparkline pal={pal} hauteur={40} dessin={p3} />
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
