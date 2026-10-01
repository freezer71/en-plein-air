import type { TrailDetail } from "@epa/api-client";
import {
  formatDurationMin,
  formatKmValue,
  formatPlaceFrom,
  formatTrailName,
} from "@epa/core";

import { t } from "@/lib/i18n";
import { SITE_URL } from "@/lib/site";

/**
 * Nom suivi de la commune de départ (« Lac Blanc, Chamonix-Mont-Blanc »),
 * sauf si le nom la contient déjà.
 */
function nameWithCommune(trail: TrailDetail): string {
  const name = formatTrailName(trail.name);
  const commune = trail.startCommune;
  if (!commune || name.toLowerCase().includes(commune.toLowerCase())) return name;
  return t("trail.seo.nameAt", { name, commune });
}

/** Titre de page d'une fiche, sans le nom du site. */
export function trailPageTitle(trail: TrailDetail): string {
  const params = {
    name: nameWithCommune(trail),
    km: formatKmValue(trail.lengthM),
    ascent: trail.ascentM,
  };
  return trail.ascentM != null && trail.ascentM > 0
    ? t("trail.seo.titleAscent", params)
    : t("trail.seo.title", params);
}

/**
 * Résumé factuel de la fiche, généré depuis les données (jamais le texte OSM
 * brut, souvent absent ou en anglais) : sert de paragraphe d'introduction et
 * de meta description.
 */
export function trailSummary(trail: TrailDetail): string {
  const km = formatKmValue(trail.lengthM);
  const parts = [t(trail.isLoop ? "trail.seo.loop" : "trail.seo.line", { km })];
  if (trail.startCommune) {
    parts[0] += ` ${
      trail.startDepartement
        ? t("trail.seo.startDepartement", {
            from: formatPlaceFrom(trail.startCommune),
            departement: trail.startDepartement,
          })
        : t("trail.seo.start", { from: formatPlaceFrom(trail.startCommune) })
    }`;
  }
  if (trail.ascentM != null && trail.ascentM > 0) {
    const ascent = t("trail.seo.ascent", { ascent: trail.ascentM });
    // Après « au départ de … », une virgule évite une phrase d'un seul tenant.
    if (trail.startCommune) parts.push(ascent);
    else parts[0] += ` ${ascent}`;
  }
  if (trail.durationEstMin != null) {
    parts.push(
      t("trail.seo.duration", { duration: formatDurationMin(trail.durationEstMin) }),
    );
  }
  const sentences = [`${parts.join(", ")}.`];
  if (trail.effortLevel != null) {
    sentences.push(
      t("trail.seo.effort", {
        label: t(`trails.effortLabels.${trail.effortLevel - 1}`).toLowerCase(),
        level: trail.effortLevel,
      }),
    );
  }
  sentences.push(t("trail.seo.source"));
  return sentences.join(" ");
}

/** Premier point du tracé [lng, lat], s'il existe. */
function startPoint(trail: TrailDetail): [number, number] | null {
  const coords = (trail.geometry as { coordinates?: number[][][] }).coordinates;
  const first = coords?.[0]?.[0];
  return first && first.length >= 2 ? [first[0]!, first[1]!] : null;
}

/** Données structurées de la fiche : fil d'Ariane + lieu de départ. */
export function trailJsonLd(trail: TrailDetail) {
  const url = `${SITE_URL}/sentiers/${trail.slug}`;
  const name = formatTrailName(trail.name);
  const start = startPoint(trail);
  const properties: { name: string; value: number; unitCode: string }[] = [
    { name: "Distance", value: trail.lengthM, unitCode: "MTR" },
  ];
  if (trail.ascentM != null)
    properties.push({ name: "Dénivelé positif", value: trail.ascentM, unitCode: "MTR" });
  if (trail.durationEstMin != null)
    properties.push({ name: "Durée estimée", value: trail.durationEstMin, unitCode: "MIN" });

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: t("trail.seo.breadcrumbHome"), item: `${SITE_URL}/` },
          { "@type": "ListItem", position: 2, name: t("trail.seo.breadcrumbTrails"), item: `${SITE_URL}/sentiers` },
          { "@type": "ListItem", position: 3, name, item: url },
        ],
      },
      {
        "@type": "TouristAttraction",
        "@id": `${url}#sentier`,
        name,
        description: trailSummary(trail),
        url,
        isAccessibleForFree: true,
        ...(start && {
          geo: { "@type": "GeoCoordinates", latitude: start[1], longitude: start[0] },
        }),
        ...(trail.startCommune && {
          address: {
            "@type": "PostalAddress",
            addressLocality: trail.startCommune,
            ...(trail.startDepartement && { addressRegion: trail.startDepartement }),
            addressCountry: "FR",
          },
        }),
        additionalProperty: properties.map((p) => ({ "@type": "PropertyValue", ...p })),
      },
    ],
  };
}
