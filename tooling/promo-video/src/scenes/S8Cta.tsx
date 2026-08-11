import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { ARCHIVO, FRAUNCES } from "../fontes";
import { Randonneur } from "../personnage/Randonneuse";
import { CLAQUE, Onde, plongeeEntree, secousse, VoileBlaze, voileEntree } from "../physique";
import { SOMBRE } from "../theme";
import { Contours } from "../ui/Contours";
import type { Scene } from "./types";

/**
 * CH8 — le CTA. Fond encre : la marque se dessine (pics du logo en traits
 * qui s'auto-tracent puis se remplissent), wordmark Fraunces, tagline,
 * badge iOS, mentions légales. Le duo s'éloigne en silhouette le long
 * d'une courbe de niveau — la marche continue.
 */
export const S8Cta: Scene = ({ chapitre, format }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const vertical = format === "9x16";

  const trace = interpolate(frame, [0, 34], [0, 1], { extrapolateRight: "clamp" });
  const remplir = interpolate(frame, [26, 44], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const wordmark = spring({ frame: frame - 30, fps, config: { damping: 15, stiffness: 160 } });
  const tagline = spring({ frame: frame - 44, fps, config: { damping: 16, stiffness: 150 } });
  const badge = spring({ frame: frame - 60, fps, config: { damping: 13, stiffness: 200 } });
  const mentions = interpolate(frame, [86, 104], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  // Le badge iOS a un poids : la colonne encaisse son atterrissage.
  const sec = secousse(frame, 65, 0.7);
  // La ligne d'action claque après le badge — la raison d'agir.
  const action = spring({ frame: frame - 78, fps, config: CLAQUE });

  // Le duo marche vers la droite en bas de cadre, en silhouette.
  const marcheX = interpolate(frame, [0, chapitre.duree], [width * 0.06, width * 0.6]);
  const persoH = height * (vertical ? 0.085 : 0.14);

  const tailleLogo = vertical ? width * 0.34 : height * 0.34;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: SOMBRE.paper,
        alignItems: "center",
        justifyContent: "center",
        // FIL ROUGE : on émerge de la pastille du dernier carton.
        transform: `scale(${plongeeEntree(frame, 10, 2.4)})`,
      }}>
      <Contours couleur={SOMBRE.inkFaint} opacite={0.14} epaisseur={1.4} />
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: height * 0.022,
          marginBottom: height * 0.06,
          transform: `translateY(${sec * 6}px)`,
        }}>
        {/* Le massif du logo : deux faces qui s'auto-dessinent puis s'emplissent */}
        <svg
          viewBox="0 0 400 260"
          width={tailleLogo}
          height={tailleLogo * 0.65}
          aria-hidden>
          <polygon
            points="60,250 205,30 250,250"
            fill={SOMBRE.ink}
            fillOpacity={remplir}
            stroke={SOMBRE.ink}
            strokeWidth={5}
            strokeDasharray={900}
            strokeDashoffset={900 * (1 - trace)}
            strokeLinejoin="round"
          />
          <polygon
            points="205,30 355,250 250,250"
            fill={SOMBRE.inkSoft}
            fillOpacity={remplir * 0.85}
            stroke={SOMBRE.inkSoft}
            strokeWidth={5}
            strokeDasharray={800}
            strokeDashoffset={800 * (1 - trace)}
            strokeLinejoin="round"
          />
          {/* Neige */}
          <path
            d="M205 30 L233 83 L219 75 L205 91 L191 76 L177 83 Z"
            fill={SOMBRE.paper}
            opacity={remplir}
          />
          {/* Balise GR */}
          <g opacity={remplir} transform="translate(128 176)">
            <rect width={42} height={14} rx={3.5} fill="#fffdf6" />
            <rect y={14} width={42} height={14} rx={3.5} fill={SOMBRE.blaze} />
          </g>
        </svg>
        <h1
          style={{
            margin: 0,
            fontFamily: FRAUNCES,
            fontWeight: 900,
            fontSize: vertical ? width * 0.105 : width * 0.05,
            color: SOMBRE.ink,
            opacity: wordmark,
            transform: `translateY(${(1 - wordmark) * 26}px)`,
          }}>
          En Plein Air
        </h1>
        <p
          style={{
            margin: 0,
            fontFamily: FRAUNCES,
            fontWeight: 600,
            fontSize: vertical ? width * 0.046 : width * 0.021,
            color: SOMBRE.inkSoft,
            opacity: tagline,
            transform: `translateY(${(1 - tagline) * 20}px)`,
            textAlign: "center",
            maxWidth: width * 0.85,
          }}>
          La montagne, balisée dans votre poche.
        </p>
        <div style={{ position: "relative", marginTop: height * 0.012 }}>
          <Onde
            frame={frame}
            depart={63}
            couleur={SOMBRE.blaze}
            taille={width * (vertical ? 0.62 : 0.3)}
            epaisseur={4}
          />
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 12,
              borderRadius: 999,
              border: `2px solid ${SOMBRE.blaze}`,
              backgroundColor: SOMBRE.paperRaised,
              color: SOMBRE.ink,
              padding: vertical ? "16px 34px" : "12px 28px",
              fontFamily: ARCHIVO,
              fontWeight: 700,
              fontSize: vertical ? width * 0.037 : width * 0.016,
              transform: `scale(${badge}) rotate(${(1 - badge) * 4}deg)`,
            }}>
            Gratuite sur iOS
            <span
              style={{
                fontWeight: 500,
                color: SOMBRE.inkSoft,
                fontSize: vertical ? width * 0.028 : width * 0.012,
              }}>
              — bientôt sur Android
            </span>
          </div>
        </div>
        {/* La raison d'agir, sous le badge. */}
        <p
          style={{
            margin: 0,
            fontFamily: ARCHIVO,
            fontWeight: 500,
            fontSize: vertical ? width * 0.031 : width * 0.014,
            color: SOMBRE.inkSoft,
            opacity: Math.min(1, action * 1.5),
            transform: `translateY(${(1 - action) * 18}px)`,
          }}>
          Téléchargez-la avant votre prochaine rando.
        </p>
      </div>

      {/* Le duo s'éloigne le long d'une courbe de niveau */}
      <div
        style={{
          position: "absolute",
          bottom: height * (vertical ? 0.115 : 0.1),
          left: 0,
          right: 0,
          height: 2,
        }}>
        <svg
          viewBox={`0 0 ${width} 60`}
          width={width}
          height={60}
          style={{ position: "absolute", bottom: -30 }}
          aria-hidden>
          <path
            d={`M -20 30 C ${width * 0.25} 14, ${width * 0.55} 44, ${width + 20} 24`}
            fill="none"
            stroke={SOMBRE.inkFaint}
            strokeOpacity={0.5}
            strokeWidth={2}
          />
        </svg>
        <div style={{ position: "absolute", left: marcheX, bottom: -4, opacity: 0.9 }}>
          <Randonneur
            qui="femme"
            pose="marche"
            hauteur={persoH}
            couleurs={{
              corps: "#31413a",
              corpsClair: "#3d5247",
              corpsFonce: "#28362f",
              sac: SOMBRE.blaze,
              accessoire: SOMBRE.inkFaint,
              ecran: SOMBRE.paperRaised,
            }}
          />
        </div>
        <div
          style={{
            position: "absolute",
            left: marcheX - persoH * 0.62,
            bottom: -2,
            opacity: 0.85,
          }}>
          <Randonneur
            qui="homme"
            pose="marche"
            hauteur={persoH * 0.96}
            dephasage={12}
            couleurs={{
              corps: "#2c3a32",
              corpsClair: "#374840",
              corpsFonce: "#232f29",
              sac: SOMBRE.blaze,
              accessoire: SOMBRE.inkFaint,
              ecran: SOMBRE.paperRaised,
            }}
          />
        </div>
      </div>

      {/* Mentions : attributions de données (+ musique si CC BY) */}
      <div
        style={{
          position: "absolute",
          bottom: height * 0.028,
          width: "100%",
          textAlign: "center",
          fontFamily: ARCHIVO,
          fontSize: vertical ? width * 0.0195 : width * 0.0095,
          lineHeight: 1.6,
          color: SOMBRE.inkFaint,
          opacity: mentions,
          padding: "0 24px",
        }}>
        Météo-France AROME & ARPEGE · OpenStreetMap · Plan IGN Géoplateforme · Norme
        DIN 33466
        <br />
        Vallée de Chamonix — zone pilote. Catalogue et planification sur
        enpleinair.koumalabs.org
      </div>
      <VoileBlaze opacite={voileEntree(frame)} />
    </AbsoluteFill>
  );
};
