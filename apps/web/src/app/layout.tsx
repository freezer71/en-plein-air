import type { Metadata } from "next";
import { Archivo, Fraunces } from "next/font/google";
import Link from "next/link";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

import { SiteHeader } from "@/components/site-header";
import { ThemeScript } from "@/components/theme-script";
import { t } from "@/lib/i18n";
import { SITE_URL } from "@/lib/site";

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  axes: ["opsz"],
});

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: t("landing.meta.title"),
  description: t("landing.meta.description"),
  openGraph: {
    type: "website",
    locale: "fr_FR",
    siteName: t("app.name"),
    title: t("landing.meta.title"),
    description: t("landing.meta.description"),
  },
  twitter: {
    card: "summary_large_image",
  },
  icons: {
    icon: "/icon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="fr"
      // Le script anti-FOUC mute `data-theme` avant l'hydratation : React ne
      // doit pas signaler la divergence attendue sur cet attribut.
      suppressHydrationWarning
      className={`${fraunces.variable} ${archivo.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        {/* Doit rester le PREMIER enfant de <body> (exécution au plus tôt). */}
        <ThemeScript />
        <SiteHeader />
        <div className="flex flex-1 flex-col">{children}</div>
        <footer className="border-t border-contour bg-paper-sunken/60">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-6 text-xs text-ink-faint">
            {/* Lockup co-brandé : tuile pixel Kouma Labs ╱ tuile icône En Plein
                Air. La tuile Kouma suit le thème — variante CLAIRE (tuile
                blanche, pixels encre) en thème clair, variante SOMBRE (tuile
                noire, pixels clairs) en thème sombre — et non l'inverse : elle
                doit s'accorder au papier, pas trancher dessus, sans quoi elle
                jure à côté de la tuile crème du produit. Cette dernière est fixe
                (c'est l'icône de l'app, elle ne s'inverse pas), et la bordure
                `contour` empêche les deux de se fondre dans le papier. */}
            <a
              href="https://koumalabs.org"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 text-ink transition-opacity hover:opacity-70"
              aria-label="En Plein Air, un produit Kouma Labs">
              <img
                src="/koumalabs/logo-mark-square-pixel-light.svg"
                alt=""
                aria-hidden
                width={24}
                height={24}
                className="rounded-[22%] border border-contour dark:hidden"
              />
              <img
                src="/koumalabs/logo-mark-square-pixel.svg"
                alt=""
                aria-hidden
                width={24}
                height={24}
                className="hidden rounded-[22%] border border-contour dark:block"
              />
              <span aria-hidden className="opacity-30">
                /
              </span>
              <img
                src="/brand/epa-mark.svg"
                alt=""
                aria-hidden
                width={24}
                height={24}
                className="rounded-[22%] border border-contour"
              />
            </a>
            <span>En cas d&apos;urgence en montagne : 112</span>
            <nav className="ml-auto flex flex-wrap gap-x-4 gap-y-1">
              <Link href="/confidentialite" className="hover:text-ink">
                Confidentialité
              </Link>
              <Link href="/mentions-legales" className="hover:text-ink">
                Mentions légales
              </Link>
              <Link href="/cgu" className="hover:text-ink">
                CGU
              </Link>
              <Link href="/cookies" className="hover:text-ink">
                Cookies
              </Link>
              <Link href="/suppression-compte" className="hover:text-ink">
                Suppression de compte
              </Link>
              <Link href="/donnees-osm" className="hover:text-ink">
                Données OSM
              </Link>
            </nav>
          </div>
        </footer>
        <Analytics />
      </body>
    </html>
  );
}
