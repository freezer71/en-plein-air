"use client";

import type { TrailSummary } from "@epa/api-client";
import { formatDurationMin } from "@epa/core";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { EffortBadge } from "@/components/effort-badge";
import { GlobeIcon, LockIcon } from "@/components/icons";
import { t } from "@/lib/i18n";
import { api, useSession } from "@/lib/web-session";

/**
 * « Mes traces » : traces GPX importées par l'utilisateur. Import depuis un
 * fichier local (lu en texte puis envoyé en JSON) ; enrichissement (dénivelé,
 * durée, effort, bivouacs, POI) calculé côté serveur. Chaque trace ouvre la
 * fiche catalogue complète (guidage, trip, favori, checkpoints) et peut être
 * publiée depuis cette fiche.
 */
export default function MesTracesPage() {
  const status = useSession((s) => s.status);
  const [trails, setTrails] = useState<TrailSummary[] | null>(null);

  const reload = useCallback(() => {
    api
      .GET("/me/trails")
      .then((res) => setTrails(res.data?.trails ?? []))
      .catch(() => setTrails([]));
  }, []);

  useEffect(() => {
    if (status === "signedIn") reload();
  }, [status, reload]);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12">
      <h1 className="font-display text-4xl font-semibold tracking-tight">
        Mes traces
      </h1>
      <p className="mt-1 text-sm text-ink-soft">
        Importez vos fichiers GPX : distance, dénivelé, durée, cotation et
        suggestions de bivouac sont calculés automatiquement. Vos traces sont
        privées par défaut ; publiez-les depuis leur fiche si vous voulez les
        partager.
      </p>

      {status === "signedOut" && (
        <p className="mt-16 text-center text-ink-soft">
          <Link href="/connexion" className="text-blaze underline underline-offset-4">
            Connectez-vous
          </Link>{" "}
          pour importer et retrouver vos traces GPX.
        </p>
      )}

      {status === "signedIn" && (
        <>
          <div className="mt-8">
            <ImportForm onImported={reload} />
          </div>

          {trails && trails.length === 0 && (
            <p className="mt-12 text-center text-ink-soft">
              Aucune trace importée pour l&apos;instant.
            </p>
          )}

          {trails && trails.length > 0 && (
            <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {trails.map((trail) => (
                <li key={trail.id}>
                  <UserTrailCard trail={trail} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  );
}

function ImportForm({ onImported }: { onImported: () => void }) {
  const [name, setName] = useState("");
  const [gpx, setGpx] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setFileName(file.name);
    // Nom par défaut = nom du fichier sans l'extension.
    setName((current) => current || file.name.replace(/\.gpx$/i, ""));
    setGpx(await file.text());
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await api.POST("/me/trails", {
      body: { ...(name.trim() ? { name: name.trim() } : {}), gpx },
    });
    setBusy(false);
    if (res.error) {
      setError(res.error.message ?? "Import impossible.");
      return;
    }
    setName("");
    setGpx("");
    setFileName(null);
    if (inputRef.current) inputRef.current.value = "";
    onImported();
  };

  const inputClass =
    "w-full rounded-xl border border-contour bg-paper-raised px-4 py-2.5 text-sm outline-none placeholder:text-ink-faint focus:border-blaze";

  return (
    <form
      onSubmit={submit}
      className="rounded-2xl border border-contour bg-paper-raised p-6 sm:flex sm:items-end sm:gap-4">
      <div className="flex-1">
        <label className="flex cursor-pointer items-center justify-between rounded-xl border border-dashed border-ink-faint px-4 py-3 text-sm text-ink-soft hover:border-blaze">
          <span>{fileName ?? "Choisir une trace GPX"}</span>
          <span className="font-semibold text-blaze">Parcourir</span>
          <input
            ref={inputRef}
            type="file"
            accept=".gpx,application/gpx+xml"
            className="hidden"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </label>
        <input
          className={`${inputClass} mt-3`}
          placeholder="Nom de la trace (optionnel)"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        {error && <p className="mt-2 text-sm font-medium text-blaze">{error}</p>}
      </div>
      <button
        type="submit"
        disabled={busy || !gpx}
        className="mt-4 w-full rounded-full bg-blaze py-2.5 px-6 font-semibold text-white transition-opacity disabled:opacity-50 sm:mt-0 sm:w-auto">
        {busy ? "Import…" : "Importer"}
      </button>
    </form>
  );
}

function UserTrailCard({ trail }: { trail: TrailSummary }) {
  return (
    <Link
      href={`/sentiers/${trail.slug}`}
      className="group block rounded-2xl border border-contour bg-paper-raised p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-ink-faint hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-display text-lg font-semibold leading-snug group-hover:text-blaze">
          {trail.name}
        </h3>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            trail.visibility === "public"
              ? "bg-blaze/10 text-blaze"
              : "bg-paper-sunken text-ink-soft"
          }`}>
          {trail.visibility === "public" ? (
            <>
              <GlobeIcon size={12} />
              {t("userTrails.visibilityPublic")}
            </>
          ) : (
            <>
              <LockIcon size={12} />
              {t("userTrails.visibilityPrivate")}
            </>
          )}
        </span>
      </div>
      <p className="mt-2 text-sm text-ink-soft">
        {(trail.lengthM / 1000).toFixed(1)} km
        {trail.ascentM != null && <> · +{trail.ascentM} m</>}
        {trail.durationEstMin != null && <> · {formatDurationMin(trail.durationEstMin)}</>}
      </p>
      {trail.effortLevel != null && (
        <div className="mt-3">
          <EffortBadge level={trail.effortLevel} />
        </div>
      )}
    </Link>
  );
}
