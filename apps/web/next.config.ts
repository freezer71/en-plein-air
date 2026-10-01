import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Les packages du workspace sont publiés en source TypeScript.
  transpilePackages: ["@epa/core", "@epa/api-client", "@epa/i18n"],
  async redirects() {
    return [
      {
        // www → domaine canonique (un seul hôte indexé).
        source: "/:path*",
        has: [{ type: "host", value: "www.enpleinair.koumalabs.org" }],
        destination: "https://enpleinair.koumalabs.org/:path*",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        // En-têtes de sécurité de base. Pas de CSP complète : le script de
        // thème anti-flash et le JSON-LD sont inline (il faudrait des nonces,
        // donc un rendu dynamique de toutes les pages) ; seul l'encadrement
        // par un site tiers est interdit.
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), payment=(), geolocation=(self)",
          },
        ],
      },
      {
        // Universal Links iOS : Apple exige ce fichier en application/json
        // (servi sans extension depuis public/.well-known/).
        source: "/.well-known/apple-app-site-association",
        headers: [{ key: "Content-Type", value: "application/json" }],
      },
    ];
  },
};

export default nextConfig;
