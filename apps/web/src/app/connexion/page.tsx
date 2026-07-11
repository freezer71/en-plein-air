import type { Metadata } from "next";

import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = {
  title: "Connexion — En Plein Air",
};

export default function ConnexionPage() {
  return <AuthForm mode="login" />;
}
