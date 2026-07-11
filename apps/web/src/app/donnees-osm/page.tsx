import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Données OpenStreetMap — En Plein Air",
};

export default function DonneesOsm() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-16">
      <h1 className="text-3xl font-semibold">Données OpenStreetMap</h1>
      <p className="mt-6 text-neutral-600 dark:text-neutral-400">
        Les sentiers d&apos;En Plein Air sont dérivés d&apos;
        <a
          className="underline underline-offset-4"
          href="https://www.openstreetmap.org/copyright"
        >
          OpenStreetMap
        </a>
        {" "}— © les contributeurs OpenStreetMap, sous licence ODbL. La base
        dérivée (tracés enrichis : dénivelé, durée, difficulté estimée) sera
        téléchargeable ici sous la même licence. Altimétrie : RGE ALTI © IGN,
        Licence Ouverte.
      </p>
    </main>
  );
}
