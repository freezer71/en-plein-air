import type { Metadata } from "next";

import { PlanifierClientFallback } from "@/components/planifier-client-fallback";
import { PlanifierView } from "@/components/planifier-view";
import { getBivouacSpots, getTrail } from "@/lib/api";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const trail = await getTrail(slug);
  return {
    // Outil de préparation : rien à proposer aux moteurs (la fiche suffit).
    robots: { index: false, follow: true },
    title: trail
      ? `Planifier un trip — ${trail.name} — En Plein Air`
      : "Sentier introuvable — En Plein Air",
  };
}

export default async function PlanifierPage({ params }: Props) {
  const { slug } = await params;
  const [trail, spots] = await Promise.all([getTrail(slug), getBivouacSpots(slug)]);

  // Trace privée : le fetch serveur anonyme revient null → repli client.
  if (!trail) return <PlanifierClientFallback slug={slug} />;

  return <PlanifierView trail={trail} spots={spots} />;
}
