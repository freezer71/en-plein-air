import type { Metadata } from "next";

import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = {
  title: "Connexion — En Plein Air",
  // Formulaire : rien à proposer aux moteurs.
  robots: { index: false, follow: true },
};

export default function ConnexionPage() {
  return <AuthForm mode="login" />;
}
