import type { Metadata } from "next";

import { TrailDetailClientFallback } from "@/components/trail-detail-client-fallback";
import { TrailDetailView } from "@/components/trail-detail-view";
import {
  getBivouacSpots,
  getTrail,
  getTrailPois,
  getTrailReglementation,
} from "@/lib/api";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const trail = await getTrail(slug);
  if (!trail) return { title: "Sentier introuvable — En Plein Air" };
  const title = `${trail.name} — randonnée de ${(trail.lengthM / 1000).toFixed(1)} km — En Plein Air`;
  const description =
    trail.description ||
    `${trail.name} : ${(trail.lengthM / 1000).toFixed(1)} km${
      trail.ascentM != null ? `, ${trail.ascentM} m de dénivelé positif` : ""
    }.`;
  return {
    title,
    description,
    alternates: { canonical: `/sentiers/${slug}` },
    openGraph: { title, description },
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

  // Le fetch serveur est anonyme : une trace privée revient null. On bascule
  // alors sur un repli client qui la recharge avec le token du propriétaire.
  if (!trail) return <TrailDetailClientFallback slug={slug} />;

  return (
    <TrailDetailView
      initialTrail={trail}
      initialSpots={spots}
      initialPois={pois}
      initialReglementation={reglementation}
    />
  );
}
