import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Mentions légales — En Plein Air",
};

export default function MentionsLegales() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-16">
      <h1 className="text-3xl font-semibold">Mentions légales</h1>
      <p className="mt-6 text-neutral-600 dark:text-neutral-400">
        Éditeur, hébergeurs (VPS UE, Vercel, Supabase) et contact seront
        renseignés ici avant l&apos;ouverture publique du service.
      </p>
    </main>
  );
}
