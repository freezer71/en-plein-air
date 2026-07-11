"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { TrailCard, type TrailCardData } from "@/components/trail-card";
import { api, useSession } from "@/lib/web-session";

export default function FavorisPage() {
  const status = useSession((s) => s.status);
  const [trails, setTrails] = useState<TrailCardData[] | null>(null);

  useEffect(() => {
    if (status !== "signedIn") return;
    api
      .GET("/me/saved-trails")
      .then((res) => setTrails(res.data?.trails ?? []))
      .catch(() => setTrails([]));
  }, [status]);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12">
      <h1 className="font-display text-4xl font-semibold tracking-tight">
        Mes favoris
      </h1>
      <p className="mt-1 text-sm text-ink-soft">
        Synchronisés avec l&apos;application mobile.
      </p>

      {status === "signedOut" && (
        <p className="mt-16 text-center text-ink-soft">
          <Link href="/connexion" className="text-blaze underline underline-offset-4">
            Connectez-vous
          </Link>{" "}
          pour retrouver vos sentiers favoris.
        </p>
      )}

      {status === "signedIn" && trails && trails.length === 0 && (
        <p className="mt-16 text-center text-ink-soft">
          Aucun favori pour l&apos;instant —{" "}
          <Link href="/sentiers" className="text-blaze underline underline-offset-4">
            explorez les sentiers
          </Link>
          .
        </p>
      )}

      {trails && trails.length > 0 && (
        <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {trails.map((trail) => (
            <li key={trail.id}>
              <TrailCard trail={trail} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
