import type { Metadata } from "next";

import { LegalLink, LegalPage, LegalSection } from "@/components/legal-page";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Mentions légales — En Plein Air",
  description:
    "Éditeur, directeur de la publication, hébergeurs et contact du service En Plein Air.",
};

export default function MentionsLegales() {
  return (
    <LegalPage title="Mentions légales">
      <LegalSection title="Éditeur">
        <p>
          Le site {LEGAL.siteName} ({LEGAL.siteUrl}) est édité par :
        </p>
        <ul className="list-none space-y-1">
          <li>{LEGAL.editor.legalName}</li>
          <li>Nom commercial : {LEGAL.editor.tradeName}</li>
          <li>{LEGAL.editor.status}</li>
          <li>{LEGAL.editor.address}</li>
          <li>SIREN : {LEGAL.editor.siren}</li>
          <li>SIRET : {LEGAL.editor.siret}</li>
          <li>
            Téléphone :{" "}
            <a
              className="text-blaze underline underline-offset-4"
              href={LEGAL.editor.phoneHref}
            >
              {LEGAL.editor.phone}
            </a>
          </li>
          <li>
            Contact :{" "}
            <a
              className="text-blaze underline underline-offset-4"
              href={`mailto:${LEGAL.contactEmail}`}
            >
              {LEGAL.contactEmail}
            </a>
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Directeur de la publication">
        <p>{LEGAL.editor.publicationDirector}</p>
      </LegalSection>

      <LegalSection title="Hébergement">
        <p>Front web :</p>
        <ul className="list-none space-y-1">
          <li>{LEGAL.hosting.web.name}</li>
          <li>{LEGAL.hosting.web.address}</li>
        </ul>
        <p className="pt-2">Application (API) et base de données :</p>
        <ul className="list-none space-y-1">
          <li>{LEGAL.hosting.backend.name}</li>
          <li>{LEGAL.hosting.backend.address}</li>
          <li>Données hébergées en {LEGAL.hosting.backend.region}.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Propriété intellectuelle">
        <p>
          La marque, le nom « En Plein Air », l’identité visuelle et le contenu
          éditorial du service sont protégés. Toute reproduction sans autorisation
          est interdite. Les données cartographiques suivent leurs licences
          propres — voir la page{" "}
          <LegalLink href="/donnees-osm">Données OpenStreetMap</LegalLink>.
        </p>
      </LegalSection>

      <LegalSection title="Données personnelles et conditions">
        <p>
          Le traitement de vos données est décrit dans la{" "}
          <LegalLink href="/confidentialite">
            politique de confidentialité
          </LegalLink>
          . L’utilisation du service est régie par les{" "}
          <LegalLink href="/cgu">conditions générales d’utilisation</LegalLink>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
