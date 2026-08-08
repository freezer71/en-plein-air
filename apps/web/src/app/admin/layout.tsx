import type { Metadata } from "next";

import { AdminShell } from "@/components/admin-shell";
import { t } from "@/lib/i18n";

// Le layout reste un Server Component : un fichier "use client" ne peut pas
// exporter de metadata. La garde de rôle vit dans <AdminShell>.
export const metadata: Metadata = {
  title: `${t("admin.title")} — ${t("app.name")}`,
  // robots.ts interdit déjà /admin ; la balise couvre les robots qui l'ignorent.
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
