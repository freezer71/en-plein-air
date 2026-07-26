"use client";

import { useCallback, useEffect, useState } from "react";

import { t } from "@/lib/i18n";

/** Numéros secondaires, rendus sur une ligne compacte sous les deux réflexes. */
const NUMEROS_SECONDAIRES: { cle: string; numero: string }[] = [
  { cle: "emergency.samu", numero: "15" },
  { cle: "emergency.police", numero: "17" },
  { cle: "emergency.pompiers", numero: "18" },
  { cle: "emergency.mer", numero: "196" },
];

/**
 * Encart « En cas d'urgence » de la fiche sentier : les numéros de secours et,
 * surtout, la position GPS de l'utilisateur en degrés décimaux — c'est la
 * première chose que demandent les secours et personne ne sait la lire sur une
 * carte sous stress. La géolocalisation n'est demandée qu'au clic (jamais au
 * chargement de la fiche) et n'est disponible qu'en contexte sécurisé
 * (localhost / HTTPS) : hors de là le navigateur déclenche l'erreur, qui tombe
 * dans le même repli que le refus utilisateur.
 */
export function EmergencyCard() {
  const [position, setPosition] = useState<{ lat: number; lng: number } | null>(
    null,
  );
  const [indisponible, setIndisponible] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [copie, setCopie] = useState(false);

  // Le « Coordonnées copiées » est un accusé de réception, pas un état durable.
  useEffect(() => {
    if (!copie) return;
    const timer = setTimeout(() => setCopie(false), 2500);
    return () => clearTimeout(timer);
  }, [copie]);

  const localiser = useCallback(() => {
    setIndisponible(false);
    setEnCours(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setEnCours(false);
        setPosition({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      () => {
        setEnCours(false);
        setPosition(null);
        setIndisponible(true);
      },
      // En montagne le premier fix est lent : on laisse du temps et on accepte
      // une position d'une minute plutôt que de ne rien afficher.
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  }, []);

  // Degrés décimaux à 5 décimales (~1 m) : le format que les secours dictent.
  const lat = position ? position.lat.toFixed(5) : null;
  const lng = position ? position.lng.toFixed(5) : null;
  const corpsSms = lat && lng ? t("emergency.smsBody", { lat, lng }) : "";

  const copier = useCallback(() => {
    if (!corpsSms) return;
    void navigator.clipboard.writeText(corpsSms).then(() => setCopie(true));
  }, [corpsSms]);

  return (
    <section
      data-testid="emergency-card"
      className="mt-10 rounded-2xl border border-contour bg-paper-raised p-6">
      <h2 className="font-display text-lg font-semibold">
        {t("emergency.title")}
      </h2>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <a
          href="tel:112"
          aria-label={t("emergency.callLabel", { number: "112" })}
          className="rounded-xl border border-contour px-4 py-3 transition-colors hover:border-blaze">
          <span className="block font-semibold text-blaze">
            {t("emergency.call112")}
          </span>
          <span className="mt-1 block text-xs text-ink-soft">
            {t("emergency.call112Desc")}
          </span>
        </a>
        <a
          href="sms:114"
          className="rounded-xl border border-contour px-4 py-3 transition-colors hover:border-blaze">
          <span className="block font-semibold text-blaze">
            {t("emergency.sms114")}
          </span>
          <span className="mt-1 block text-xs text-ink-soft">
            {t("emergency.sms114Desc")}
          </span>
        </a>
      </div>

      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {NUMEROS_SECONDAIRES.map(({ cle, numero }) => (
          <li key={numero}>
            <a
              href={`tel:${numero}`}
              aria-label={t("emergency.callLabel", { number: numero })}
              className="text-blaze underline-offset-4 hover:underline">
              {t(cle)}
            </a>
          </li>
        ))}
      </ul>

      <p className="mt-4 text-xs text-ink-faint">{t("emergency.advice")}</p>

      <div className="mt-5 rounded-xl border border-contour bg-paper-sunken px-4 py-4">
        <p className="text-xs uppercase tracking-wider text-ink-faint">
          {t("emergency.myPosition")}
        </p>

        {lat && lng && (
          <p
            data-testid="emergency-coords"
            className="mt-1.5 font-display text-2xl font-semibold tabular-nums sm:text-3xl">
            {lat}, {lng}
          </p>
        )}

        {indisponible && (
          <p className="mt-1.5 text-sm text-ink-soft">
            {t("emergency.positionUnavailable")}
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <button
            type="button"
            onClick={localiser}
            disabled={enCours}
            data-testid="emergency-show-position"
            className="rounded-full border border-contour px-4 py-1.5 font-semibold text-blaze transition-colors hover:border-blaze disabled:opacity-50">
            {enCours ? "…" : t("emergency.showPosition")}
          </button>

          {lat && lng && (
            <>
              <button
                type="button"
                onClick={copier}
                data-testid="emergency-copy"
                className="rounded-full border border-contour px-4 py-1.5 font-semibold text-blaze transition-colors hover:border-blaze">
                {t("emergency.copy")}
              </button>
              {/* Le SMS pré-rempli passe là où un appel ne passe plus. */}
              <a
                href={`sms:114?body=${encodeURIComponent(corpsSms)}`}
                className="font-semibold text-blaze underline underline-offset-4">
                {t("emergency.sms114WithPosition")}
              </a>
            </>
          )}

          {/* aria-live : le retour de copie n'est visible que quelques secondes. */}
          <span aria-live="polite" className="text-xs text-ink-faint">
            {copie ? t("emergency.copied") : ""}
          </span>
        </div>
      </div>
    </section>
  );
}
