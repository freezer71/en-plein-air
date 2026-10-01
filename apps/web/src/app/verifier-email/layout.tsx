import type { Metadata } from "next";

import { t } from "@/lib/i18n";

// Page privée (client) : le layout serveur porte ses métadonnées. Rien à
// proposer aux moteurs de recherche.
export const metadata: Metadata = {
  title: `${t("verifyEmail.title")} — ${t("app.name")}`,
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
