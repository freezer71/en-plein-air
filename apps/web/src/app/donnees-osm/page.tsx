import type { Metadata } from "next";

import { LegalPage, LegalSection } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Données OpenStreetMap — En Plein Air",
  description:
    "Attribution et licences des données cartographiques utilisées par En Plein Air (OpenStreetMap, IGN).",
};

export default function DonneesOsm() {
  return (
    <LegalPage
      title="Données OpenStreetMap"
      intro={
        <>
          En Plein Air s’appuie sur des données ouvertes. Cette page en précise
          les sources et les licences.
        </>
      }
    >
      <LegalSection title="Sentiers (OpenStreetMap)">
        <p>
          Les sentiers d’En Plein Air sont dérivés d’
          <a
            className="text-blaze underline underline-offset-4"
            href="https://www.openstreetmap.org/copyright"
          >
            OpenStreetMap
          </a>{" "}
          — © les contributeurs OpenStreetMap, sous licence ODbL. La base dérivée
          (tracés enrichis : dénivelé, durée, difficulté estimée) est mise à
          disposition sous cette même licence ; contactez-nous pour l’obtenir.
        </p>
      </LegalSection>

      <LegalSection title="Altimétrie et cartes IGN">
        <p>
          Les données d’altitude proviennent de RGE ALTI® © IGN, sous Licence
          Ouverte. Le fond de carte « Plan IGN » et les couches de relief sont
          fournis par la Géoplateforme de l’IGN.
        </p>
        <p>
          Les points d’eau et campings signalés sur les tracés proviennent de
          la BD TOPO® © IGN, sous Licence Ouverte (Etalab).
        </p>
      </LegalSection>

      <LegalSection title="Fonds de carte">
        <p>
          Les fonds de carte vectoriels par défaut sont fournis par OpenFreeMap
          (données OpenStreetMap). Le rendu du relief peut utiliser des tuiles
          d’élévation ouvertes.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
