import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { ARCHIVO } from "../fontes";
import { CLAIR } from "../theme";
import { Contours } from "../ui/Contours";
import { Randonneur } from "./Randonneuse";

/**
 * Banc d'essai du duo : elle et lui côte à côte dans les situations du
 * storyboard. La marche boucle (cycles déphasés), la sortie du téléphone
 * fait des allers-retours.
 */
export const EssaiPersonnage: React.FC = () => {
  const frame = useCurrentFrame();
  // Aller-retour 0 → 1 → 0 sur 60 frames pour la pose téléphone.
  const p = interpolate(frame % 60, [0, 22, 38, 60], [0, 1, 1, 0]);
  return (
    <AbsoluteFill style={{ backgroundColor: CLAIR.paper }}>
      <Contours couleur={CLAIR.inkFaint} opacite={0.16} epaisseur={1.2} />
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-evenly",
          paddingBottom: 60,
        }}>
        {/* Duo de dos, face au massif */}
        <Cellule nom="Contemplation">
          <div style={{ display: "flex", alignItems: "flex-end" }}>
            <Randonneur qui="femme" pose="contemplation" hauteur={400} />
            <div style={{ marginLeft: -104 }}>
              <Randonneur qui="homme" pose="contemplation" hauteur={400} dephasage={9} />
            </div>
          </div>
        </Cellule>
        {/* Elle sort le téléphone */}
        <Cellule nom="Le téléphone">
          <Randonneur qui="femme" pose="sort-telephone" progression={p} hauteur={400} />
        </Cellule>
        {/* Duo en marche, cycles déphasés */}
        <Cellule nom="En marche">
          <div style={{ display: "flex", alignItems: "flex-end" }}>
            <div style={{ marginRight: -96 }}>
              <Randonneur qui="homme" pose="marche" hauteur={400} dephasage={11} />
            </div>
            <Randonneur qui="femme" pose="marche" hauteur={400} />
          </div>
        </Cellule>
        {/* Duo assis au bivouac, face à face */}
        <Cellule nom="Au bivouac">
          <div style={{ display: "flex", alignItems: "flex-end" }}>
            <Randonneur qui="femme" pose="assise" hauteur={400} />
            <div style={{ marginLeft: -130 }}>
              <Randonneur qui="homme" pose="assise" hauteur={400} miroir dephasage={17} />
            </div>
          </div>
        </Cellule>
      </div>
      {/* Ligne de sol commune */}
      <div
        style={{
          position: "absolute",
          left: 40,
          right: 40,
          bottom: 116,
          height: 2,
          backgroundColor: CLAIR.contour,
        }}
      />
    </AbsoluteFill>
  );
};

function Cellule({ nom, children }: { nom: string; children: React.ReactNode }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 12,
      }}>
      {children}
      <div style={{ fontFamily: ARCHIVO, fontSize: 22, color: CLAIR.inkSoft }}>
        {nom}
      </div>
    </div>
  );
}
