import type { Metadata } from "next";

import { LegalLink, LegalPage, LegalSection } from "@/components/legal-page";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Conditions générales d’utilisation — En Plein Air",
  description:
    "Règles d’utilisation du service En Plein Air : compte, contenu, sécurité en montagne et responsabilité.",
};

export default function Cgu() {
  return (
    <LegalPage
      title="Conditions générales d’utilisation"
      intro={
        <>
          Ces conditions régissent votre utilisation d’En Plein Air (le
          « service »). En créant un compte ou en utilisant le service, vous les
          acceptez.
        </>
      }
    >
      <LegalSection title="Objet du service">
        <p>
          En Plein Air est une application de randonnée et de bivouac : catalogue
          de sentiers issus d’OpenStreetMap, guidage GPS consultable hors-ligne et
          météo de montagne. Le service est fourni en français et couvre un
          périmètre géographique limité, appelé à évoluer.
        </p>
      </LegalSection>

      <LegalSection title="Compte">
        <p>
          Certaines fonctionnalités nécessitent un compte. Vous vous engagez à
          fournir une adresse email valide, à la vérifier, à choisir un mot de
          passe robuste (12 caractères minimum) et à préserver la confidentialité
          de vos identifiants. Vous êtes responsable de l’activité réalisée depuis
          votre compte.
        </p>
      </LegalSection>

      <LegalSection title="Votre contenu">
        <p>
          Vous conservez vos droits sur le contenu que vous créez (traces GPX
          importées, points de repère, sorties). Ce contenu est{" "}
          <strong>privé par défaut</strong>. Si une fonctionnalité vous permet de
          le publier, vous garantissez disposer des droits nécessaires et nous
          accordez le droit de l’héberger et de l’afficher dans ce cadre. Vous
          vous engagez à ne pas publier de contenu illicite, dangereux ou portant
          atteinte aux droits d’autrui ou à des espaces protégés.
        </p>
      </LegalSection>

      <LegalSection title="Contenus publiés et modération">
        <p>
          Nous appliquons une <strong>tolérance zéro</strong> à l’égard des
          contenus répréhensibles et des comportements abusifs : contenus
          offensants, haineux, illicites, trompeurs ou dangereux, atteintes aux
          droits d’autrui, spam.
        </p>
        <p>
          Tout sentier publié peut être <strong>signalé</strong> directement
          depuis l’application, y compris sans compte. Les signalements sont
          examinés <strong>sous 24 heures</strong> ; les contenus contraires aux
          présentes conditions sont retirés, et leurs auteurs peuvent voir leur
          compte suspendu ou supprimé. Vous pouvez également{" "}
          <strong>masquer l’ensemble des contenus d’un auteur</strong> depuis la
          fiche d’un sentier ; ce masquage est réversible depuis « Mon compte ».
        </p>
      </LegalSection>

      <LegalSection title="Sécurité en montagne et responsabilité">
        <p>
          Les informations fournies (tracés, durées, difficultés, météo, points
          d’eau ou de bivouac) sont <strong>indicatives</strong> et peuvent être
          incomplètes ou erronées. Elles ne remplacent pas votre préparation, votre
          jugement, ni les sources officielles (bulletins d’avalanche,
          réglementations locales, arrêtés). La pratique de la randonnée et du
          bivouac comporte des risques que vous assumez. En cas d’urgence en
          montagne, composez le 112. Dans les limites permises par la loi, notre
          responsabilité ne saurait être engagée pour les conséquences d’un usage
          du service sur le terrain.
        </p>
      </LegalSection>

      <LegalSection title="Disponibilité et évolution">
        <p>
          Le service est fourni « en l’état », sans garantie de disponibilité
          continue. Nous pouvons le faire évoluer, en modifier ou en suspendre des
          fonctionnalités.
        </p>
      </LegalSection>

      <LegalSection title="Résiliation">
        <p>
          Vous pouvez supprimer votre compte à tout moment depuis l’application
          (voir{" "}
          <LegalLink href="/suppression-compte">Suppression de compte</LegalLink>
          ). Nous pouvons suspendre ou clôturer un compte en cas de manquement à
          ces conditions.
        </p>
      </LegalSection>

      <LegalSection title="Données personnelles">
        <p>
          Le traitement de vos données est décrit dans la{" "}
          <LegalLink href="/confidentialite">
            politique de confidentialité
          </LegalLink>
          .
        </p>
      </LegalSection>

      <LegalSection title="Droit applicable">
        <p>
          Ces conditions sont soumises au droit français. En cas de litige et à
          défaut de résolution amiable, les tribunaux français sont compétents.
          Pour toute question :{" "}
          <a
            className="text-blaze underline underline-offset-4"
            href={`mailto:${LEGAL.contactEmail}`}
          >
            {LEGAL.contactEmail}
          </a>
          .
        </p>
      </LegalSection>
    </LegalPage>
  );
}
