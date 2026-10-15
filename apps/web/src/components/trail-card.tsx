import Link from "next/link";

import { formatDurationMin, formatKmValue, formatTrailName } from "@epa/core";

import { EffortBadge } from "@/components/effort-badge";

export interface TrailCardData {
  id: string;
  slug: string;
  name: string;
  ref?: string;
  lengthM: number;
  ascentM?: number;
  durationEstMin?: number;
  effortLevel?: number;
  distanceM?: number;
}

export function TrailCard({ trail }: { trail: TrailCardData }) {
  return (
    <Link
      href={`/sentiers/${trail.slug}`}
      // Pas de préchargement : la fiche est une route ISR, donc « statique »
      // pour Next, qui la précharge EN ENTIER malgré son loading.tsx — rendu
      // serveur + 4 appels API (dont la jointure zones) par carte visible, et
      // la liste change à chaque déplacement de la carte du catalogue
      // (mesuré : ~10 fiches rendues par geste, pic mémoire postgis).
      prefetch={false}
      className="group block rounded-2xl border border-contour bg-paper-raised p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-ink-faint hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-display text-lg font-semibold leading-snug group-hover:text-blaze">
          {formatTrailName(trail.name)}
        </h3>
        {trail.ref && (
          <span className="shrink-0 rounded bg-paper-sunken px-1.5 py-0.5 text-[11px] font-semibold tracking-wide text-ink-soft">
            {trail.ref}
          </span>
        )}
      </div>

      <p className="mt-2 text-sm text-ink-soft">
        {formatKmValue(trail.lengthM)} km
        {trail.ascentM != null && <> · +{trail.ascentM} m</>}
        {trail.durationEstMin != null && (
          <> · {formatDurationMin(trail.durationEstMin)}</>
        )}
      </p>

      <div className="mt-3 flex items-center gap-2">
        {trail.effortLevel != null && <EffortBadge level={trail.effortLevel} />}
        {trail.distanceM != null && (
          <span className="text-xs text-ink-faint">
            à {formatKmValue(trail.distanceM)} km
          </span>
        )}
      </div>
    </Link>
  );
}
