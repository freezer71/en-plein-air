"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { ArrowLeftIcon, ArrowRightIcon } from "@/components/icons";
import { api, useSession } from "@/lib/web-session";

/** Taille de page du catalogue admin (offset/limit, pas de COUNT global). */
const ADMIN_PAGE_SIZE = 50;

interface AdminTrail {
  id: string;
  slug: string;
  name: string;
  lengthM: number;
  ascentM?: number;
  effortLevel?: number;
}

/**
 * Interface d'administration du catalogue : création d'un sentier depuis un
 * fichier GPX (enrichissement automatique côté serveur), édition, suppression.
 */
export default function AdminPage() {
  const { status, user } = useSession();
  const [trails, setTrails] = useState<AdminTrail[]>([]);
  const [offset, setOffset] = useState(0);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const reload = useCallback(() => {
    api
      .GET("/trails", {
        params: {
          query: {
            limit: ADMIN_PAGE_SIZE,
            ...(offset > 0 ? { offset } : {}),
          },
        },
      })
      .then((res) => {
        setTrails(res.data?.trails ?? []);
        setNextOffset(res.data?.nextOffset ?? null);
      })
      .catch(() => {
        setTrails([]);
        setNextOffset(null);
      });
  }, [offset]);

  useEffect(() => {
    if (user?.role === "admin") reload();
  }, [user, reload]);

  if (status === "loading") return null;
  if (user?.role !== "admin") {
    return (
      <main className="flex flex-1 items-center justify-center px-6 py-24 text-center">
        <p className="text-ink-soft">
          Espace réservé aux administrateurs.{" "}
          <Link href="/connexion" className="text-blaze underline underline-offset-4">
            Se connecter
          </Link>
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12">
      <h1 className="font-display text-4xl font-semibold tracking-tight">
        Administration
      </h1>
      <p className="mt-1 text-sm text-ink-soft">
        Ajoutez un sentier depuis une trace GPX : distance, dénivelé, durée et
        cotation sont calculés automatiquement.
      </p>

      {message && (
        <p className="mt-4 rounded-xl border border-contour bg-paper-raised px-4 py-3 text-sm">
          {message}
        </p>
      )}

      <ReportQueue
        onChanged={(msg) => {
          setMessage(msg);
          reload();
        }}
      />

      <div className="mt-8 grid gap-10 lg:grid-cols-[2fr_3fr]">
        <CreateTrailForm
          onDone={(msg) => {
            setMessage(msg);
            reload();
          }}
        />
        <TrailTable
          trails={trails}
          hasPrev={offset > 0}
          hasNext={nextOffset != null}
          onPrev={() => setOffset((o) => Math.max(0, o - ADMIN_PAGE_SIZE))}
          onNext={() => setOffset((o) => o + ADMIN_PAGE_SIZE)}
          onChanged={(msg) => {
            setMessage(msg);
            reload();
          }}
        />
      </div>
    </main>
  );
}

/** Libellés français des motifs de signalement (l'API stocke des slugs). */
const REPORT_REASON_LABELS: Record<string, string> = {
  contenu_inapproprie: "Contenu inapproprié",
  danger: "Informations dangereuses",
  droits: "Atteinte aux droits",
  spam: "Spam",
  autre: "Autre",
};

type AdminReport = {
  id: string;
  reason: string;
  comment: string;
  createdAt: string;
  trailId: string;
  trailSlug: string;
  trailName: string;
  trailDeleted: boolean;
};

/**
 * File de modération : les signalements ouverts, à traiter sous 24 h (délai
 * annoncé dans les CGU). Supprimer le sentier et clore le signalement sont deux
 * gestes distincts — un signalement peut être infondé.
 */
function ReportQueue({ onChanged }: { onChanged: (message: string) => void }) {
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    void api
      .GET("/admin/reports", { params: { query: { status: "open", limit: 50 } } })
      .then((res) => setReports((res.data?.reports ?? []) as AdminReport[]))
      .catch(() => setReports([]));
  }, [tick]);

  const close = async (report: AdminReport, status: "resolved" | "rejected") => {
    const res = await api.PATCH("/admin/reports/{reportId}", {
      params: { path: { reportId: report.id } },
      body: { status },
    });
    onChanged(
      res.error
        ? "Clôture impossible."
        : `Signalement ${status === "resolved" ? "traité" : "rejeté"}.`,
    );
    setTick((n) => n + 1);
  };

  const removeTrail = async (report: AdminReport) => {
    if (!window.confirm(`Supprimer « ${report.trailName} » ?`)) return;
    const res = await api.DELETE("/admin/trails/{trailId}", {
      params: { path: { trailId: report.trailId } },
    });
    if (res.error) {
      onChanged("Suppression impossible.");
      return;
    }
    await close(report, "resolved");
  };

  if (reports.length === 0) return null;

  return (
    <section className="mt-8 rounded-2xl border border-blaze bg-paper-raised p-6">
      <h2 className="font-display text-xl font-semibold text-blaze">
        Signalements à traiter ({reports.length})
      </h2>
      <ul className="mt-4 divide-y divide-contour">
        {reports.map((report) => (
          <li key={report.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
            <div className="min-w-0 flex-1">
              <p className="font-medium">
                {report.trailDeleted ? (
                  <span className="text-ink-soft">
                    {report.trailName} (sentier supprimé)
                  </span>
                ) : (
                  <Link
                    href={`/sentiers/${report.trailSlug}`}
                    className="hover:text-blaze">
                    {report.trailName}
                  </Link>
                )}
              </p>
              <p className="text-ink-soft">
                {REPORT_REASON_LABELS[report.reason] ?? report.reason}
                {" · "}
                {new Date(report.createdAt).toLocaleDateString("fr-FR")}
              </p>
              {report.comment && (
                <p className="mt-1 italic text-ink-soft">« {report.comment} »</p>
              )}
            </div>
            <div className="flex gap-2">
              {!report.trailDeleted && (
                <button
                  type="button"
                  onClick={() => void removeTrail(report)}
                  className="rounded-full border border-blaze px-3 py-1 text-blaze">
                  Supprimer le sentier
                </button>
              )}
              <button
                type="button"
                onClick={() => void close(report, "resolved")}
                className="rounded-full border border-contour px-3 py-1">
                Traité
              </button>
              <button
                type="button"
                onClick={() => void close(report, "rejected")}
                className="rounded-full border border-contour px-3 py-1">
                Rejeter
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CreateTrailForm({ onDone }: { onDone: (message: string) => void }) {
  const [name, setName] = useState("");
  const [ref, setRef] = useState("");
  const [description, setDescription] = useState("");
  const [gpx, setGpx] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    setGpx(await file.text());
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await api.POST("/admin/trails", {
      body: {
        name: name.trim(),
        ...(ref.trim() ? { ref: ref.trim() } : {}),
        ...(description.trim() ? { description: description.trim() } : {}),
        gpx,
      },
    });
    setBusy(false);
    if (res.error) {
      setError(res.error.message ?? "Création impossible.");
      return;
    }
    setName("");
    setRef("");
    setDescription("");
    setGpx("");
    setFileName(null);
    onDone(
      `« ${res.data.name} » créé : ${(res.data.lengthM / 1000).toFixed(1)} km, ` +
        `+${res.data.ascentM ?? "?"} m, effort ${res.data.effortLevel ?? "?"}/5.`,
    );
  };

  const inputClass =
    "w-full rounded-xl border border-contour bg-paper-raised px-4 py-2.5 text-sm outline-none placeholder:text-ink-faint focus:border-blaze";

  return (
    <form
      onSubmit={submit}
      className="h-fit rounded-2xl border border-contour bg-paper-raised p-6">
      <h2 className="font-display text-xl font-semibold">Nouveau sentier</h2>
      <div className="mt-4 flex flex-col gap-3">
        <input
          className={inputClass}
          placeholder="Nom du sentier *"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <input
          className={inputClass}
          placeholder="Référence balisage (ex. GR 5, PR)"
          value={ref}
          onChange={(e) => setRef(e.target.value)}
        />
        <textarea
          className={`${inputClass} min-h-24 resize-y`}
          placeholder="Description : points d'eau, passages délicats, conseils…"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <label className="flex cursor-pointer items-center justify-between rounded-xl border border-dashed border-ink-faint px-4 py-3 text-sm text-ink-soft hover:border-blaze">
          <span>{fileName ?? "Trace GPX *"}</span>
          <span className="font-semibold text-blaze">Choisir un fichier</span>
          <input
            type="file"
            accept=".gpx,application/gpx+xml"
            className="hidden"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </label>
      </div>

      {error && <p className="mt-3 text-sm font-medium text-blaze">{error}</p>}

      <button
        type="submit"
        disabled={busy || !name.trim() || !gpx}
        className="mt-5 w-full rounded-full bg-blaze py-2.5 font-semibold text-white transition-opacity disabled:opacity-50">
        {busy ? "Création…" : "Créer le sentier"}
      </button>
    </form>
  );
}

function TrailTable({
  trails,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onChanged,
}: {
  trails: AdminTrail[];
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onChanged: (message: string) => void;
}) {
  const [editing, setEditing] = useState<AdminTrail | null>(null);
  const [description, setDescription] = useState("");
  // Édition en cours : ignore les réponses de préchargement obsolètes si l'admin
  // enchaîne les clics « Décrire » sur plusieurs sentiers.
  const loadingId = useRef<string | null>(null);

  // La liste (TrailSummary) ne porte pas la description : on la précharge depuis
  // la fiche détaillée, sinon « Enregistrer » écraserait le texte existant par
  // une chaîne vide.
  const startEdit = (trail: AdminTrail) => {
    loadingId.current = trail.id;
    setEditing(trail);
    setDescription("");
    void api
      .GET("/trails/{slug}", { params: { path: { slug: trail.slug } } })
      .then((res) => {
        if (loadingId.current === trail.id && res.data) {
          setDescription(res.data.description ?? "");
        }
      })
      .catch(() => {});
  };

  const cancelEdit = () => {
    loadingId.current = null;
    setEditing(null);
  };

  const remove = async (trail: AdminTrail) => {
    if (!window.confirm(`Supprimer « ${trail.name} » ?`)) return;
    const res = await api.DELETE("/admin/trails/{trailId}", {
      params: { path: { trailId: trail.id } },
    });
    onChanged(res.error ? "Suppression impossible." : `« ${trail.name} » supprimé.`);
  };

  const saveDescription = async () => {
    if (!editing) return;
    const res = await api.PATCH("/admin/trails/{trailId}", {
      params: { path: { trailId: editing.id } },
      body: { description },
    });
    onChanged(
      res.error ? "Mise à jour impossible." : `« ${editing.name} » mis à jour.`,
    );
    cancelEdit();
  };

  return (
    <section>
      <h2 className="font-display text-xl font-semibold">
        Catalogue ({trails.length})
      </h2>
      <ul className="mt-4 divide-y divide-contour rounded-2xl border border-contour bg-paper-raised">
        {trails.map((trail) => (
          <li key={trail.id} className="flex items-center gap-3 px-4 py-3 text-sm">
            <div className="min-w-0 flex-1">
              <Link
                href={`/sentiers/${trail.slug}`}
                className="font-medium hover:text-blaze">
                {trail.name}
              </Link>
              <p className="text-xs text-ink-faint">
                {(trail.lengthM / 1000).toFixed(1)} km
                {trail.ascentM != null && ` · +${trail.ascentM} m`}
                {trail.effortLevel != null && ` · effort ${trail.effortLevel}/5`}
              </p>
            </div>
            <button
              onClick={() => startEdit(trail)}
              className="text-xs text-ink-soft underline-offset-4 hover:underline">
              Décrire
            </button>
            <button
              onClick={() => void remove(trail)}
              className="text-xs text-blaze underline-offset-4 hover:underline">
              Supprimer
            </button>
          </li>
        ))}
      </ul>

      {(hasPrev || hasNext) && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <button
            onClick={onPrev}
            disabled={!hasPrev}
            className="inline-flex items-center gap-1.5 rounded-full border border-contour px-4 py-1.5 font-medium text-ink-soft transition-colors hover:border-ink disabled:opacity-40 disabled:hover:border-contour">
            <ArrowLeftIcon size={14} />
            Précédents
          </button>
          <button
            onClick={onNext}
            disabled={!hasNext}
            className="inline-flex items-center gap-1.5 rounded-full border border-contour px-4 py-1.5 font-medium text-ink-soft transition-colors hover:border-ink disabled:opacity-40 disabled:hover:border-contour">
            Suivants
            <ArrowRightIcon size={14} />
          </button>
        </div>
      )}

      {editing && (
        <div className="mt-4 rounded-2xl border border-contour bg-paper-raised p-4">
          <p className="text-sm font-medium">{editing.name}</p>
          <textarea
            autoFocus
            className="mt-2 min-h-20 w-full resize-y rounded-xl border border-contour bg-paper px-3 py-2 text-sm outline-none focus:border-blaze"
            placeholder="Nouvelle description…"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <div className="mt-2 flex gap-3">
            <button
              onClick={() => void saveDescription()}
              className="rounded-full bg-ink px-4 py-1.5 text-xs font-semibold text-paper-raised">
              Enregistrer
            </button>
            <button
              onClick={cancelEdit}
              className="text-xs text-ink-faint underline-offset-4 hover:underline">
              Annuler
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
