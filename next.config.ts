import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Mammoth is CommonJS with separate browser mappings; leaving it external
  // avoids bundler-specific require rewrites. PDF parsing now uses unpdf,
  // a serverless-safe pure-JS build that should be bundled normally.
  serverExternalPackages: ["mammoth"],
};

export default nextConfig;
