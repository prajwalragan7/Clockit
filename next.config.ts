import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // database drivers and PDF parser load runtime assets, so keep them out of the bundle
  serverExternalPackages: ["pg", "@electric-sql/pglite", "unpdf", "mongodb"],
};

export default nextConfig;
