"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { api, useSession } from "@/lib/web-session";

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
  const [message, setMessage] = useState<string | null>(null);

  const reload = useCallback(() => {
    api
      .GET("/trails", { params: { query: { limit: 100 } } })
      .then((res) => setTrails(res.data?.trails ?? []))
      .catch(() => setTrails([]));
  }, []);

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

      <div className="mt-8 grid gap-10 lg:grid-cols-[2fr_3fr]">
        <CreateTrailForm
          onDone={(msg) => {
            setMessage(msg);
            reload();
          }}
        />
        <TrailTable
          trails={trails}
          onChanged={(msg) => {
            setMessage(msg);
            reload();
          }}
        />
      </div>
    </main>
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
  onChanged,
}: {
  trails: AdminTrail[];
  onChanged: (message: string) => void;
}) {
  const [editing, setEditing] = useState<AdminTrail | null>(null);
  const [description, setDescription] = useState("");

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
    setEditing(null);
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
              onClick={() => {
                setEditing(trail);
                setDescription("");
              }}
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
              onClick={() => setEditing(null)}
              className="text-xs text-ink-faint underline-offset-4 hover:underline">
              Annuler
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
