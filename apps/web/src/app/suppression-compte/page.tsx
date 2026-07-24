import type { Metadata } from "next";

import { LegalLink, LegalPage, LegalSection } from "@/components/legal-page";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Suppression de compte — En Plein Air",
  description:
    "Comment supprimer définitivement votre compte En Plein Air et toutes vos données (droit à l’effacement).",
};

export default function SuppressionCompte() {
  return (
    <LegalPage
      title="Suppression de compte"
      intro={
        <>
          Vous pouvez supprimer votre compte En Plein Air et toutes les données
          associées, directement depuis l’application, à tout moment et sans avoir
          à nous contacter. C’est la mise en œuvre de votre droit à l’effacement.
        </>
      }
    >
      <LegalSection title="Depuis l’application mobile">
        <ol className="list-decimal space-y-2 pl-5">
          <li>Ouvrez l’onglet « Profil ».</li>
          <li>Appuyez sur « Mon compte ».</li>
          <li>
            Dans la « Zone de danger », saisissez le mot{" "}
            <strong>SUPPRIMER</strong> pour confirmer.
          </li>
          <li>Appuyez sur « Supprimer définitivement ».</li>
        </ol>
      </LegalSection>

      <LegalSection title="Depuis le site web">
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            Connectez-vous, puis ouvrez la page{" "}
            <LegalLink href="/compte">Mon compte</LegalLink>.
          </li>
          <li>
            Dans la « Zone de danger », saisissez <strong>SUPPRIMER</strong> et
            confirmez.
          </li>
        </ol>
      </LegalSection>

      <LegalSection title="Ce qui est supprimé">
        <p>
          La suppression est <strong>immédiate et définitive</strong>. Sont
          effacés : votre compte, votre adresse email et votre nom d’affichage,
          votre mot de passe, vos sessions, ainsi que tout votre contenu — sentiers
          favoris, sorties (« trips »), points de repère et de bivouac, et traces
          GPX. Cette action est <strong>irréversible</strong> : nous ne pouvons pas
          restaurer un compte supprimé.
        </p>
        <p>
          Des copies résiduelles peuvent subsister temporairement dans les
          journaux techniques ou les sauvegardes de nos hébergeurs, puis
          disparaissent selon leurs cycles de rotation.
        </p>
      </LegalSection>

      <LegalSection title="Besoin d’aide ?">
        <p>
          Si vous ne parvenez pas à supprimer votre compte depuis l’application,
          écrivez-nous à{" "}
          <a
            className="text-blaze underline underline-offset-4"
            href={`mailto:${LEGAL.contactEmail}`}
          >
            {LEGAL.contactEmail}
          </a>{" "}
          et nous procéderons à l’effacement.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
