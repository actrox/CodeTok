import type { NextConfig } from "next";

// Building for GitHub Pages? Set NEXT_PUBLIC_BASE_PATH=/repository-name at build time.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH?.trim() || "";

const nextConfig: NextConfig = {
  // Keep Turbopack rooted at the CodeTok app even when the workspace root has
  // another lockfile (GitTok). All dependencies live in codetok/node_modules.
  turbopack: { root: process.cwd() },
  output: "export",
  trailingSlash: true,
  basePath: basePath || undefined,
  assetPrefix: basePath || undefined,
  images: { unoptimized: true },
  poweredByHeader: false,
};

export default nextConfig;
