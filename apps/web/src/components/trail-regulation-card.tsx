"use client";

import type { TrailReglementation, ZoneBivouac } from "@epa/api-client";
import type { UiIconName } from "@epa/core";

import { Icon } from "@/components/icons";
import { t } from "@/lib/i18n";
import { safeHttpUrl } from "@/lib/zones-layer";

/**
 * Encart « Réglementation bivouac » de la fiche sentier : verdict agrégé
 * (statut le plus restrictif des zones que le tracé traverse), détail des
 * zones avec liens officiels, et disclaimer — jamais de « autorisé » : hors
 * zone connue, seuls les arrêtés locaux font foi.
 */
export function TrailRegulationCard({
  reglementation,
}: {
  reglementation: TrailReglementation | null;
}) {
  // API indisponible au rendu : pas d'encart plutôt qu'un encart faux.
  if (!reglementation) return null;

  const { verdict, zones } = reglementation;
  const meta = VERDICTS[verdict] ?? VERDICTS.aucune;

  return (
    <section
      data-testid="regulation-card"
      className="mt-10 rounded-2xl border border-contour bg-paper-raised p-6">
      <h2 className="font-display text-lg font-semibold">
        {t("regulation.title")}
      </h2>

      <p
        data-testid="regulation-verdict"
        className={`mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold ${meta.className}`}>
        <Icon name={meta.icon} size={16} />
        {t(meta.label)}
      </p>

      {zones.length > 0 && (
        <ul className="mt-4 space-y-3">
          {zones.map((zone) => {
            // Schemes verrouillés sur http(s) : l'URL de fiche INPN vient
            // d'un amont tiers, elle ne doit jamais porter autre chose.
            const officielle = safeHttpUrl(zone.urlOfficielle);
            const fiche = safeHttpUrl(zone.urlFiche);
            return (
              <li
                key={zone.id}
                className="rounded-xl border border-contour px-4 py-3 text-sm">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <strong>{zone.nomSite}</strong>
                  <span className="text-xs text-ink-faint">
                    {t(TYPE_LABELS[zone.type] ?? "regulation.title")}
                  </span>
                </div>
                <p className="mt-1 text-ink-soft">{zone.regle}</p>
                {(officielle || fiche) && (
                  <p className="mt-1.5 space-x-3 text-xs">
                    {officielle && (
                      <a
                        href={officielle}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-blaze underline underline-offset-4">
                        {t("regulation.seeRule")}
                      </a>
                    )}
                    {fiche && (
                      <a
                        href={fiche}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-blaze underline underline-offset-4">
                        {t("regulation.inpnSheet")}
                      </a>
                    )}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-4 text-xs text-ink-faint">{t("regulation.disclaimer")}</p>
    </section>
  );
}

const VERDICTS: Record<
  string,
  { label: string; icon: UiIconName; className: string }
> = {
  interdit: {
    label: "regulation.verdictInterdit",
    icon: "interdit",
    // Le rouge « danger » de la palette est porté par --blaze (cf. globals.css).
    className: "bg-blaze/10 text-blaze",
  },
  reglemente: {
    label: "regulation.verdictReglemente",
    icon: "alerte",
    className: "bg-warning/10 text-warning",
  },
  info: {
    label: "regulation.verdictInfo",
    icon: "info",
    className: "bg-paper-sunken text-ink-soft",
  },
  aucune: {
    label: "regulation.verdictAucune",
    icon: "feuille",
    className: "bg-success/10 text-success",
  },
};

const TYPE_LABELS: Record<ZoneBivouac["type"], string> = {
  pn_coeur: "regulation.typePnCoeur",
  pn_adhesion: "regulation.typePnAdhesion",
  rnn: "regulation.typeRnn",
  rnr: "regulation.typeRnr",
  rnc: "regulation.typeRnc",
  rb: "regulation.typeRb",
  rncfs: "regulation.typeRncfs",
  apb: "regulation.typeApb",
};
