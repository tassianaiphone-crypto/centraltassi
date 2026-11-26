import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg", "xlsx", "mammoth"],
  outputFileTracingIncludes: {
    "/guia": ["./GUIA.md"],
  },
  experimental: {
    serverActions: { bodySizeLimit: "10mb" },
  },
};

export default nextConfig;
