import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Les packages du workspace sont publiés en source TypeScript.
  transpilePackages: ["@epa/core", "@epa/api-client", "@epa/i18n"],
};

export default nextConfig;
