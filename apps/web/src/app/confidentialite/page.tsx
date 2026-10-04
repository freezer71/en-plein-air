import type { Metadata } from "next";

import { LegalLink, LegalPage, LegalSection } from "@/components/legal-page";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Politique de confidentialité — En Plein Air",
  description:
    "Données personnelles traitées par En Plein Air, finalités, durées de conservation, sous-traitants et vos droits.",
};

export default function Confidentialite() {
  return (
    <LegalPage
      title="Politique de confidentialité"
      intro={
        <>
          En Plein Air (« le service ») est une application de randonnée et de
          bivouac. Cette page décrit les données personnelles que nous traitons,
          pourquoi, combien de temps, avec qui, et les droits dont vous disposez.
          Nous limitons la collecte au strict nécessaire au fonctionnement du
          service.
        </>
      }
    >
      <LegalSection title="Responsable de traitement">
        <p>
          Le responsable de traitement est {LEGAL.editor.legalName},{" "}
          {LEGAL.editor.status.toLowerCase()} exerçant sous le nom commercial{" "}
          {LEGAL.editor.tradeName}. Pour toute question relative à vos
          données ou pour exercer vos droits :{" "}
          <a
            className="text-blaze underline underline-offset-4"
            href={`mailto:${LEGAL.contactEmail}`}
          >
            {LEGAL.contactEmail}
          </a>
          .
        </p>
      </LegalSection>

      <LegalSection title="Données que nous traitons">
        <p>Selon votre usage du service :</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Compte</strong> : adresse email, pseudo facultatif, et mot
            de passe (jamais stocké en clair — uniquement une empreinte chiffrée
            argon2id). Si vous vous connectez avec Apple ou Google, un
            identifiant technique fourni par ce service. Nous ne demandons ni
            votre nom, ni votre date de naissance, ni votre numéro de téléphone.
          </li>
          <li>
            <strong>Vérification de l’email</strong> : un code à usage unique
            (stocké haché) envoyé à votre adresse pour confirmer votre inscription.
          </li>
          <li>
            <strong>Contenu que vous créez</strong> : sentiers favoris, sorties
            planifiées (« trips »), points de repère et de bivouac, et traces GPX
            que vous importez. Ces traces et points sont des{" "}
            <strong>données de géolocalisation</strong> et restent privés par
            défaut.
          </li>
          <li>
            <strong>Signalements</strong> : si vous signalez un contenu sans
            être connecté, nous conservons une empreinte cryptographique de
            votre adresse IP — jamais l’adresse elle-même — uniquement pour
            limiter les envois abusifs.
          </li>
          <li>
            <strong>Données techniques</strong> : lors de chaque requête, notre
            serveur journalise temporairement la date, la route appelée, le
            statut et la durée de la réponse, à des fins de sécurité et de bon
            fonctionnement. Ces journaux ne contiennent{" "}
            <strong>
              ni votre adresse IP, ni les paramètres de vos requêtes
            </strong>{" "}
            — donc ni vos coordonnées, ni vos recherches de lieux.
          </li>
        </ul>
        <p>
          Nous n’utilisons <strong>aucun outil de mesure d’audience, de
          publicité ou de traçage tiers</strong>.
        </p>
      </LegalSection>

      <LegalSection title="Finalités et bases légales">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Fournir le service (compte, favoris, sorties, guidage) —{" "}
            <em>exécution du contrat</em> (nos conditions d’utilisation).
          </li>
          <li>
            Vérifier votre adresse email et sécuriser l’accès (rotation des
            jetons, détection de réutilisation) — <em>intérêt légitime</em> à la
            sécurité, et exécution du contrat.
          </li>
          <li>
            Assurer la disponibilité et prévenir les abus (journaux d’accès) —{" "}
            <em>intérêt légitime</em>.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Géolocalisation">
        <p>
          La localisation n’est demandée que <strong>lorsque l’application est
          utilisée</strong> (jamais en arrière-plan). Votre position exacte sert
          à afficher votre progression sur la carte et à vous guider :{" "}
          <strong>elle ne quitte pas votre appareil</strong>.
        </p>
        <p>
          Pour chercher les sentiers autour de vous ou la météo du secteur, nous
          avons besoin de savoir approximativement où vous êtes. Dans ce cas,
          l’application <strong>arrondit votre position à environ un
          kilomètre</strong> avant de la transmettre : le serveur ne reçoit
          jamais votre position exacte. Cette zone approximative sert au seul
          calcul de la réponse ; elle n’est ni conservée en base, ni journalisée,
          ni rattachée à votre compte.
        </p>
      </LegalSection>

      <LegalSection title="Destinataires et sous-traitants">
        <p>
          Nous ne vendons ni ne louons vos données. Elles sont traitées par des
          prestataires techniques, strictement pour faire fonctionner le service :
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>{LEGAL.hosting.backend.name}</strong> — hébergement de l’API
            et de la base de données, en{" "}
            <strong>{LEGAL.hosting.backend.region}</strong>.
          </li>
          <li>
            <strong>{LEGAL.hosting.web.name}</strong> — hébergement et diffusion
            du site web.
          </li>
          <li>
            <strong>Resend</strong> (Resend, Inc., États-Unis) — envoi des emails
            de vérification. Reçoit votre adresse email et le code de vérification.
          </li>
          <li>
            <strong>IGN — Géoplateforme</strong> et <strong>Open-Meteo</strong>{" "}
            (UE) — recherche de lieux et météo, via notre serveur (votre identité
            ne leur est pas transmise).
          </li>
          <li>
            <strong>Fonds de carte</strong> (OpenFreeMap, Plan IGN, tuiles
            d’élévation) — chargés directement par votre appareil pour afficher la
            carte ; ces fournisseurs voient donc l’adresse IP de votre terminal et
            la zone consultée.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Transferts hors Union européenne">
        <p>
          Notre base de données et notre API sont hébergées dans l’Union
          européenne. Certains prestataires sont toutefois établis aux États-Unis
          — notamment <strong>Resend</strong> (emails), l’hébergeur du site et
          certains fournisseurs de tuiles cartographiques. Les transferts
          correspondants s’appuient sur les garanties prévues par le RGPD
          (clauses contractuelles types et/ou certification applicable). Vous
          pouvez nous contacter pour plus de détails.
        </p>
      </LegalSection>

      <LegalSection title="Durées de conservation">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Compte et contenu</strong> : conservés tant que votre compte
            est actif. À la suppression du compte, ils sont{" "}
            <strong>effacés définitivement</strong> (voir ci-dessous).
          </li>
          <li>
            <strong>Jetons de session</strong> (refresh tokens) : au plus 60 jours,
            renouvelés à l’usage ; les jetons expirés sont purgés automatiquement.
          </li>
          <li>
            <strong>Codes de vérification email</strong> : 15 minutes, puis
            invalidés.
          </li>
          <li>
            <strong>Journaux d’accès</strong> : conservés de façon limitée par
            notre hébergeur, à des fins techniques et de sécurité.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Sécurité">
        <p>
          Les échanges se font en HTTPS. Les mots de passe sont protégés par un
          hachage argon2id (jamais stockés en clair). Les jetons de session sont
          stockés hachés côté serveur, avec rotation et détection de réutilisation.
        </p>
      </LegalSection>

      <LegalSection title="Vos droits">
        <p>
          Conformément au RGPD, vous disposez des droits d’accès, de
          rectification, d’effacement, de limitation, d’opposition et de
          portabilité. Vous pouvez :
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            supprimer vous-même votre compte et toutes vos données depuis
            l’application (voir la page{" "}
            <LegalLink href="/suppression-compte">
              Suppression de compte
            </LegalLink>
            ) ;
          </li>
          <li>
            nous écrire à{" "}
            <a
              className="text-blaze underline underline-offset-4"
              href={`mailto:${LEGAL.contactEmail}`}
            >
              {LEGAL.contactEmail}
            </a>{" "}
            pour exercer tout autre droit.
          </li>
        </ul>
        <p>
          Vous pouvez également introduire une réclamation auprès de la CNIL
          (
          <a
            className="text-blaze underline underline-offset-4"
            href="https://www.cnil.fr"
          >
            cnil.fr
          </a>
          ).
        </p>
      </LegalSection>

      <LegalSection title="Cookies et stockage local">
        <p>
          Le service n’utilise pas de cookies de traçage. Détails sur le stockage
          local (jetons de session, préférence de thème) :{" "}
          <LegalLink href="/cookies">page Cookies</LegalLink>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
