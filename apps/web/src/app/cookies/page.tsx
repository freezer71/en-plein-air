import type { Metadata } from "next";

import { LegalLink, LegalPage, LegalSection } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Cookies et stockage local — En Plein Air",
  description:
    "En Plein Air n’utilise pas de cookies de traçage : seulement un stockage local strictement fonctionnel.",
};

export default function Cookies() {
  return (
    <LegalPage
      title="Cookies et stockage local"
      intro={
        <>
          En Plein Air n’utilise <strong>aucun cookie publicitaire ni de
          traçage</strong>, et aucun outil de mesure d’audience tiers. Nous
          n’avons donc pas de bandeau de consentement à afficher.
        </>
      }
    >
      <LegalSection title="Ce que nous stockons sur votre appareil">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Jetons de session</strong> (dans le stockage local du
            navigateur, et dans le stockage sécurisé sur mobile) : ils vous
            maintiennent connecté. Strictement nécessaires au fonctionnement, ils
            sont exemptés de consentement.
          </li>
          <li>
            <strong>Préférence de thème</strong> (clair / sombre / système) : pour
            réafficher le service selon votre choix.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Requêtes vers des services tiers">
        <p>
          L’affichage des cartes charge des tuiles depuis des fournisseurs
          externes (OpenFreeMap, IGN, tuiles d’élévation). Ces requêtes exposent
          l’adresse IP de votre appareil à ces fournisseurs, sans dépôt de cookie
          de traçage de notre part. Voir la{" "}
          <LegalLink href="/confidentialite">
            politique de confidentialité
          </LegalLink>
          .
        </p>
      </LegalSection>

      <LegalSection title="Comment l’effacer">
        <p>
          Vous pouvez vous déconnecter pour supprimer les jetons de session, ou
          vider le stockage local de votre navigateur. Sur mobile, la
          déconnexion ou la suppression de l’application efface ces données.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
