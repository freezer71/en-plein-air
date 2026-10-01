import type { Metadata } from "next";

import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = {
  title: "Créer un compte — En Plein Air",
  // Formulaire : rien à proposer aux moteurs.
  robots: { index: false, follow: true },
};

export default function InscriptionPage() {
  return <AuthForm mode="register" />;
}
