"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

const EFFORT_LABELS = ["Facile", "Modéré", "Soutenu", "Difficile", "Très diff."];

/**
 * Barre de filtres du catalogue : recherche, niveaux d'effort, « autour de
 * moi ». L'état vit dans l'URL (partageable, rendue côté serveur).
 */
export function TrailFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const [search, setSearch] = useState(params.get("q") ?? "");
  const selected = new Set(
    (params.get("effort") ?? "").split(",").filter(Boolean).map(Number),
  );
  const nearMe = params.has("near");

  // Recherche avec un léger débounce pour éviter une navigation par frappe.
  useEffect(() => {
    const handle = setTimeout(() => {
      if ((params.get("q") ?? "") !== search) {
        navigate({ q: search });
      }
    }, 350);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  function navigate(patch: Record<string, string | null>) {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  }

  function toggleEffort(level: number) {
    const set = new Set(selected);
    if (set.has(level)) set.delete(level);
    else set.add(level);
    navigate({ effort: [...set].sort().join(",") || null });
  }

  function toggleNearMe() {
    if (nearMe) {
      navigate({ near: null });
      return;
    }
    navigator.geolocation?.getCurrentPosition(
      (pos) =>
        navigate({
          near: `${pos.coords.latitude.toFixed(5)},${pos.coords.longitude.toFixed(5)}`,
        }),
      () => navigate({ near: null }),
      { timeout: 8000 },
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Rechercher un sentier…"
        className="w-full rounded-xl border border-contour bg-paper-raised px-4 py-2.5 text-sm outline-none placeholder:text-ink-faint focus:border-blaze"
        aria-label="Rechercher un sentier"
      />
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-ink-faint">
          Effort
        </span>
        {EFFORT_LABELS.map((label, i) => {
          const level = i + 1;
          const active = selected.has(level);
          return (
            <button
              key={level}
              onClick={() => toggleEffort(level)}
              aria-pressed={active}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                active
                  ? "border-blaze bg-blaze text-white"
                  : "border-contour bg-paper-raised text-ink-soft hover:border-ink-faint"
              }`}>
              {level} · {label}
            </button>
          );
        })}
        <button
          onClick={toggleNearMe}
          aria-pressed={nearMe}
          className={`ml-auto rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
            nearMe
              ? "border-ink bg-ink text-paper-raised"
              : "border-contour bg-paper-raised text-ink-soft hover:border-ink-faint"
          }`}>
          📍 Autour de moi
        </button>
      </div>
    </div>
  );
}
