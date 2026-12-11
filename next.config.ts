import type { NextConfig } from "next";
import path from "node:path";

/**
 * All paths are resolved from the project root (process.cwd()).
 * Nothing is hardcoded to a drive letter, so the project folder can be copied
 * to another machine or drive and still work.
 *
 * NOTE: `output: "standalone"` is deliberately NOT used. In standalone mode the
 * server's cwd becomes `.next/standalone`, which would make the data directory
 * silently relocate into the build output. A local single-user workbench needs
 * a stable cwd, not a container bundle.
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  // better-sqlite3 is a native module: keep it external to the server bundle.
  serverExternalPackages: ["better-sqlite3"],
  // keep build traces rooted at the project so nothing resolves outside it
  outputFileTracingRoot: path.join(process.cwd()),
  eslint: {
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
