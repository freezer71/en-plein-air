import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Politique de confidentialité — En Plein Air",
};

export default function Confidentialite() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-16">
      <h1 className="text-3xl font-semibold">Politique de confidentialité</h1>
      <p className="mt-6 text-neutral-600 dark:text-neutral-400">
        Cette page détaillera les traitements de données personnelles (compte,
        traces GPS, partage de position), leurs bases légales, les durées de
        conservation et vos droits. Elle sera rédigée avec l&apos;AIPD avant
        l&apos;ouverture des inscriptions.
      </p>
    </main>
  );
}
