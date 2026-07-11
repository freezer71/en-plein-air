import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { TripPlanner } from "@/components/trip-planner";
import { formatDuration, getBivouacSpots, getTrail } from "@/lib/api";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const trail = await getTrail(slug);
  return {
    title: trail
      ? `Planifier un trip — ${trail.name} — En Plein Air`
      : "Sentier introuvable — En Plein Air",
  };
}

export default async function PlanifierPage({ params }: Props) {
  const { slug } = await params;
  const [trail, spots] = await Promise.all([getTrail(slug), getBivouacSpots(slug)]);
  if (!trail) notFound();

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
      <nav className="text-sm">
        <Link
          href={`/sentiers/${slug}`}
          className="text-ink-faint underline-offset-4 hover:text-ink hover:underline">
          ← {trail.name}
        </Link>
      </nav>
      <h1 className="mt-5 font-display text-4xl font-semibold tracking-tight">
        Planifier un trip — {trail.name}
      </h1>
      <p className="mt-1 text-sm text-ink-soft">
        {(trail.lengthM / 1000).toFixed(1)} km
        {trail.ascentM != null && ` · +${trail.ascentM} m`}
        {trail.durationEstMin != null && ` · ${formatDuration(trail.durationEstMin)}`}
      </p>

      <TripPlanner
        trail={{
          id: trail.id,
          name: trail.name,
          lengthM: trail.lengthM,
          elevationProfile: (trail.elevationProfile ?? []) as [number, number][],
        }}
        spots={spots}
      />
    </main>
  );
}
