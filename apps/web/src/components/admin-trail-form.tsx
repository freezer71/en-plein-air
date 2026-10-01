"use client";

import { useState } from "react";

import { formatKmValue } from "@epa/core";
import { createTrail } from "@/lib/admin-api";
import { t } from "@/lib/i18n";
import { BUTTON_PRIMARY_CLASS, CARD_CLASS, INPUT_CLASS } from "@/lib/ui-classes";

/** Création d'un sentier de catalogue depuis une trace GPX. */
export function AdminTrailForm({ onDone }: { onDone: (message: string) => void }) {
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
    const created = await createTrail({
      name: name.trim(),
      ...(ref.trim() ? { ref: ref.trim() } : {}),
      ...(description.trim() ? { description: description.trim() } : {}),
      gpx,
    });
    setBusy(false);
    if (!created) {
      setError(t("admin.trails.form.error"));
      return;
    }
    setName("");
    setRef("");
    setDescription("");
    setGpx("");
    setFileName(null);
    onDone(
      t("admin.trails.form.created", {
        name: created.name,
        km: formatKmValue(created.lengthM),
        ascent: created.ascentM ?? t("admin.common.unavailable"),
        effort: created.effortLevel ?? t("admin.common.unavailable"),
      }),
    );
  };

  return (
    <form onSubmit={submit} className={`h-fit ${CARD_CLASS}`}>
      <h2 className="font-display text-xl font-semibold">
        {t("admin.trails.form.title")}
      </h2>
      <p className="mt-1 text-sm text-ink-soft">{t("admin.trails.form.subtitle")}</p>

      <div className="mt-4 flex flex-col gap-3">
        <input
          className={INPUT_CLASS}
          placeholder={t("admin.trails.form.name")}
          aria-label={t("admin.trails.form.name")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <input
          className={INPUT_CLASS}
          placeholder={t("admin.trails.form.ref")}
          aria-label={t("admin.trails.form.ref")}
          value={ref}
          onChange={(e) => setRef(e.target.value)}
        />
        <textarea
          className={`${INPUT_CLASS} min-h-24 resize-y`}
          placeholder={t("admin.trails.form.description")}
          aria-label={t("admin.trails.form.description")}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed border-ink-faint px-4 py-3 text-sm text-ink-soft hover:border-blaze">
          <span className="truncate">{fileName ?? t("admin.trails.form.gpx")}</span>
          <span className="shrink-0 font-semibold text-blaze">
            {t("admin.trails.form.gpxPick")}
          </span>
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
        className={`mt-5 w-full ${BUTTON_PRIMARY_CLASS}`}>
        {busy ? t("admin.trails.form.submitting") : t("admin.trails.form.submit")}
      </button>
    </form>
  );
}
