"use client";

import type { BivouacSpot, TrailDetail } from "@epa/api-client";
import Link from "next/link";
import { useEffect, useState } from "react";

import { PlanifierView } from "@/components/planifier-view";
import { api, useSession } from "@/lib/web-session";

type Loaded = { trail: TrailDetail; spots: BivouacSpot[] };
type State = "loading" | "notfound" | Loaded;

/**
 * Repli client de la planification pour une trace privée : le Server Component
 * ne peut pas la charger (auth web en localStorage). On la recharge avec le
 * token du propriétaire avant de monter le planificateur.
 */
export function PlanifierClientFallback({ slug }: { slug: string }) {
  const status = useSession((s) => s.status);
  const [state, setState] = useState<State>("loading");

  useEffect(() => {
    if (status === "loading") return;
    let cancelled = false;
    void (async () => {
      const [t, s] = await Promise.all([
        api.GET("/trails/{slug}", { params: { path: { slug } } }),
        api.GET("/trails/{slug}/bivouac-spots", { params: { path: { slug } } }),
      ]);
      if (cancelled) return;
      if (!t.data) {
        setState("notfound");
        return;
      }
      setState({ trail: t.data, spots: s.data?.spots ?? [] });
    })();
    return () => {
      cancelled = true;
    };
  }, [status, slug]);

  if (state === "loading") {
    return (
      <main className="flex flex-1 items-center justify-center px-6 py-24 text-center">
        <p className="text-ink-faint">Chargement…</p>
      </main>
    );
  }

  if (state === "notfound") {
    return (
      <main className="flex flex-1 items-center justify-center px-6 py-24 text-center">
        <p className="text-ink-soft">
          Sentier introuvable.
          {status === "signedOut" && (
            <>
              {" "}
              <Link
                href="/connexion"
                className="text-blaze underline underline-offset-4">
                Connectez-vous
              </Link>{" "}
              pour planifier votre trace privée.
            </>
          )}
        </p>
      </main>
    );
  }

  return <PlanifierView trail={state.trail} spots={state.spots} />;
}
