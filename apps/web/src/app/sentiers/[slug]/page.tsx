import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";

import { JsonLd } from "@/components/json-ld";
import { TrailDetailView } from "@/components/trail-detail-view";
import {
  getBivouacSpots,
  getTrail,
  getTrailPois,
  getTrailReglementation,
} from "@/lib/api";
import { t } from "@/lib/i18n";
import { trailJsonLd, trailPageTitle, trailSummary } from "@/lib/trail-seo";

interface Props {
  params: Promise<{ slug: string }>;
}

// Aucune fiche pré-générée au build, mais le tableau (même vide) rend la route
// ISR : chaque fiche est rendue à sa première visite puis servie depuis le
// cache Vercel (revalidation au rythme des fetchs, 5 min). Sans lui, chaque
// visite — robots compris — relançait un rendu serveur et 4 appels API.
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const trail = await getTrail(slug);
  // Introuvable : la page appelle notFound() (404 + noindex automatiques ;
  // Next ignore les métadonnées d'une page en 404).
  if (!trail) return {};
  const title = `${trailPageTitle(trail)} — ${t("app.name")}`;
  const description = trailSummary(trail);
  return {
    title,
    description,
    alternates: { canonical: `/sentiers/${trail.slug}` },
    // Fiches trop pauvres ou traces d'utilisateurs : consultables, mais pas
    // proposées aux moteurs (critère unique côté API, cf. `indexable`).
    ...(!trail.indexable && { robots: { index: false, follow: true } }),
    // `openGraph` remplace celui du layout : on y remet l'image du site.
    openGraph: { title, description, images: ["/opengraph-image"] },
  };
}

export default async function SentierPage({ params }: Props) {
  const { slug } = await params;
  const [trail, spots, pois, reglementation] = await Promise.all([
    getTrail(slug),
    getBivouacSpots(slug),
    getTrailPois(slug),
    getTrailReglementation(slug),
  ]);

  // Le fetch serveur est anonyme : une trace privée revient introuvable. La
  // 404 rend `not-found.tsx`, qui tente un rechargement authentifié côté
  // client (le propriétaire voit sa trace) tout en répondant 404 aux robots.
  if (!trail) notFound();
  // Slug périmé résolu par l'API via l'identifiant OSM : 308 vers l'adresse
  // canonique (anciens liens, nom changé dans OSM).
  if (trail.slug !== slug) permanentRedirect(`/sentiers/${trail.slug}`);

  return (
    <>
      {trail.visibility === "public" && <JsonLd data={trailJsonLd(trail)} />}
      <TrailDetailView
        initialTrail={trail}
        initialSpots={spots}
        initialPois={pois}
        initialReglementation={reglementation}
      />
    </>
  );
}
