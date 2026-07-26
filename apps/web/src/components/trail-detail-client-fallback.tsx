"use client";

import type {
  BivouacSpot,
  TrailDetail,
  TrailPoi,
  TrailReglementation,
} from "@epa/api-client";
import Link from "next/link";
import { useEffect, useState } from "react";

import { TrailDetailView } from "@/components/trail-detail-view";
import { api, refreshSession, useSession } from "@/lib/web-session";

type Loaded = {
  trail: TrailDetail;
  spots: BivouacSpot[];
  pois: TrailPoi[];
  reglementation: TrailReglementation | null;
};
type State = "loading" | "notfound" | Loaded;

/**
 * Repli client de la fiche sentier : le Server Component est toujours anonyme
 * (auth web en localStorage, invisible du serveur) et ne peut donc pas charger
 * une trace privée. Ce composant recharge le sentier avec le token de
 * l'utilisateur — le propriétaire voit sa trace privée, et une trace tout juste
 * publiée reste consultable même si le cache serveur la croit encore absente.
 */
export function TrailDetailClientFallback({ slug }: { slug: string }) {
  const status = useSession((s) => s.status);
  const [state, setState] = useState<State>("loading");

  useEffect(() => {
    // On attend la fin du bootstrap de session : le token doit être posé avant
    // le fetch, sinon la requête du propriétaire partirait en anonyme.
    if (status === "loading") return;
    let cancelled = false;
    const load = () =>
      Promise.all([
        api.GET("/trails/{slug}", { params: { path: { slug } } }),
        api.GET("/trails/{slug}/bivouac-spots", { params: { path: { slug } } }),
        api.GET("/trails/{slug}/pois", { params: { path: { slug } } }),
        api.GET("/trails/{slug}/reglementation", { params: { path: { slug } } }),
      ]);
    void (async () => {
      let [t, s, p, r] = await load();
      // Les routes sentier sont à auth optionnelle : un Bearer expiré n'y
      // provoque pas de 401 mais un résultat anonyme (trace privée = introuvable).
      // Le propriétaire connecté doit donc rafraîchir puis rejouer une fois avant
      // de conclure à une absence réelle.
      if (!t.data && status === "signedIn" && (await refreshSession())) {
        if (cancelled) return;
        [t, s, p, r] = await load();
      }
      if (cancelled) return;
      if (!t.data) {
        setState("notfound");
        return;
      }
      setState({
        trail: t.data,
        spots: s.data?.spots ?? [],
        pois: p.data?.pois ?? [],
        reglementation: r.data ?? null,
      });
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
              S&apos;il s&apos;agit de votre trace privée,{" "}
              <Link
                href="/connexion"
                className="text-blaze underline underline-offset-4">
                connectez-vous
              </Link>
              .
            </>
          )}
        </p>
      </main>
    );
  }

  return (
    <TrailDetailView
      initialTrail={state.trail}
      initialSpots={state.spots}
      initialPois={state.pois}
      initialReglementation={state.reglementation}
    />
  );
}
