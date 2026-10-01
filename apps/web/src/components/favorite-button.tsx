"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { StarIcon, StarOutlineIcon } from "@/components/icons";
import { t } from "@/lib/i18n";
import { api, setTrailSaved, useSession } from "@/lib/web-session";

/** Bouton favori d'une fiche sentier — synchronisé avec l'app mobile. */
export function FavoriteButton({ trailId }: { trailId: string }) {
  const router = useRouter();
  const status = useSession((s) => s.status);
  const [saved, setSaved] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (status !== "signedIn") {
      setSaved(null);
      return;
    }
    let cancelled = false;
    api
      .GET("/me/saved-trails")
      .then((res) => {
        if (!cancelled) {
          setSaved(res.data?.trails.some((t) => t.id === trailId) ?? false);
        }
      })
      .catch(() => !cancelled && setSaved(false));
    return () => {
      cancelled = true;
    };
  }, [status, trailId]);

  const toggle = async () => {
    if (status !== "signedIn") {
      router.push("/connexion");
      return;
    }
    if (saved == null) return;
    setBusy(true);
    if (await setTrailSaved(trailId, !saved)) {
      setSaved(!saved);
    }
    setBusy(false);
  };

  const active = saved === true;
  return (
    <button
      onClick={() => void toggle()}
      disabled={busy}
      aria-pressed={active}
      className={`inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full border px-5 text-sm font-semibold transition-colors disabled:opacity-60 ${
        active
          ? "border-blaze bg-blaze text-white"
          : "border-contour bg-paper-raised text-ink hover:border-blaze hover:text-blaze"
      }`}>
      {active ? <StarIcon size={16} /> : <StarOutlineIcon size={16} />}
      {active ? t("favorites.inFavorites") : t("favorites.addToFavorites")}
    </button>
  );
}
