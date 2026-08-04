import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Les packages du workspace sont publiés en source TypeScript.
  transpilePackages: ["@epa/core", "@epa/api-client", "@epa/i18n"],
  async headers() {
    return [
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
