import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { defaultEntitlements, hasFeature } from "@epa/core";

import { EffortBadge } from "@/components/effort-badge";
import { ElevationProfile } from "@/components/elevation-profile";
import { FavoriteButton } from "@/components/favorite-button";
import { TrailPoiMap } from "@/components/trail-poi-map";
import { WeatherWindows } from "@/components/weather-windows";
import { formatDuration, getBivouacSpots, getTrail, getTrailPois } from "@/lib/api";

// URL de l'API vue du navigateur (l'export GPX est un lien direct).
const PUBLIC_API_URL =
  process.env.NEXT_PUBLIC_EPA_API_URL ?? "http://localhost:8781/v1";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const trail = await getTrail(slug);
  if (!trail) return { title: "Sentier introuvable — En Plein Air" };
  return {
    title: `${trail.name} — randonnée de ${(trail.lengthM / 1000).toFixed(1)} km — En Plein Air`,
    description:
      trail.description ||
      `${trail.name} : ${(trail.lengthM / 1000).toFixed(1)} km${
        trail.ascentM != null ? `, ${trail.ascentM} m de dénivelé positif` : ""
      }.`,
  };
}

export default async function SentierPage({ params }: Props) {
  const { slug } = await params;
  const [trail, spots, pois] = await Promise.all([
    getTrail(slug),
    getBivouacSpots(slug),
    getTrailPois(slug),
  ]);
  if (!trail) notFound();

  // Milieu du tracé + altitude de départ : le point météo de la fiche.
  const coords = (trail.geometry as unknown as GeoJSON.MultiLineString).coordinates.flat();
  const mid = coords[Math.floor(coords.length / 2)];
  const elevation = trail.elevationProfile?.[0]?.[1];

  const stats: [string, string][] = [
    ["Distance", `${(trail.lengthM / 1000).toFixed(1)} km`],
  ];
  if (trail.ascentM != null) stats.push(["Dénivelé +", `${trail.ascentM} m`]);
  if (trail.descentM != null) stats.push(["Dénivelé -", `${trail.descentM} m`]);
  if (trail.durationEstMin != null)
    stats.push(["Durée estimée", formatDuration(trail.durationEstMin)]);
  if (trail.technicityLevel != null)
    stats.push(["Technicité", `${trail.technicityLevel}/5`]);
  if (trail.riskLevel != null) stats.push(["Risque", `${trail.riskLevel}/5`]);

  return (
    <main className="flex-1">
      <div className="mx-auto w-full max-w-6xl px-6 py-10">
        <nav className="text-sm">
          <Link
            href="/sentiers"
            className="text-ink-faint underline-offset-4 hover:text-ink hover:underline">
            ← Tous les sentiers
          </Link>
        </nav>

        <header className="mt-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">
                {trail.name}
              </h1>
              {trail.ref && (
                <span className="rounded bg-paper-sunken px-2 py-1 text-xs font-semibold tracking-wide text-ink-soft">
                  {trail.ref}
                </span>
              )}
              {trail.effortLevel != null && (
                <EffortBadge level={trail.effortLevel} />
              )}
            </div>
            {trail.description && (
              <p className="mt-4 max-w-2xl leading-relaxed text-ink-soft">
                {trail.description}
              </p>
            )}
          </div>
          <div className="flex items-center gap-3">
            {hasFeature(defaultEntitlements(), "multi_day_planning") && (
              <Link
                href={`/sentiers/${trail.slug}/planifier`}
                data-testid="trail-plan-trip"
                className="rounded-full bg-ink px-4 py-1.5 text-sm font-semibold text-paper-raised transition-colors hover:bg-blaze">
                🎒 Planifier ce trip
              </Link>
            )}
            <a
              href={`${PUBLIC_API_URL}/trails/${trail.slug}/gpx`}
              download={`${trail.slug}.gpx`}
              data-testid="trail-export-gpx"
              className="rounded-full border border-contour px-4 py-1.5 text-sm font-semibold text-ink-soft transition-colors hover:border-ink hover:text-ink">
              ↓ GPX
            </a>
            <FavoriteButton trailId={trail.id} />
          </div>
        </header>

        <dl className="mt-8 flex flex-wrap gap-x-12 gap-y-5">
          {stats.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs uppercase tracking-wider text-ink-faint">
                {label}
              </dt>
              <dd className="mt-0.5 font-display text-2xl font-semibold">
                {value}
              </dd>
            </div>
          ))}
        </dl>

        <div className="mt-10">
          <TrailPoiMap
            slug={slug}
            geometry={trail.geometry as unknown as GeoJSON.MultiLineString}
            spots={spots}
            pois={pois}
          />
        </div>

        {trail.elevationProfile && trail.elevationProfile.length > 1 && (
          <div className="mt-10 rounded-2xl border border-contour bg-paper-raised p-6">
            <ElevationProfile
              profile={trail.elevationProfile as [number, number][]}
            />
          </div>
        )}

        {mid && (
          <WeatherWindows
            lat={mid[1]}
            lng={mid[0]}
            elevation={elevation != null ? Math.round(elevation) : undefined}
            durationEstMin={trail.durationEstMin}
          />
        )}

        <p className="mt-10 text-xs text-ink-faint">
          Cotation et durée estimées automatiquement — elles ne remplacent ni
          votre préparation ni votre jugement. Tracé dérivé d&apos;
          <a
            className="underline"
            href="https://www.openstreetmap.org/copyright">
            OpenStreetMap
          </a>{" "}
          (ODbL). En cas d&apos;urgence : 112.
        </p>
      </div>
    </main>
  );
}
