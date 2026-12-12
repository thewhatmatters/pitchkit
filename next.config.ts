import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {
  transpilePackages: ["@whatmatters/wmds"],
  serverExternalPackages: ["postgres"],
  agentRules: false,
  // Dev only: let the LAN preview (http://Bos-Mac-mini.local:<port>) load the dev client and HMR.
  allowedDevOrigins: ["Bos-Mac-mini.local"],
};

// Dev-only: the platform proxy needs a local Postgres for the bound Hyperdrive
// (CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE). `next build` must not start it.
export default function config(phase: string): NextConfig {
  if (phase === PHASE_DEVELOPMENT_SERVER) initOpenNextCloudflareForDev();
  return nextConfig;
}
