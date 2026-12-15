import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // pino writes to stdout with Node streams; keep it out of the bundle.
  serverExternalPackages: ["pino"],
  // RFC 9728 well-known paths reach the discovery route (no route lives under .well-known).
  async rewrites() {
    return [
      "/.well-known/oauth-protected-resource/api/mcp",
      "/.well-known/oauth-protected-resource",
    ].map((source) => ({
      source,
      destination: "/api/mcp/oauth-protected-resource",
    }))
  },
}

export default nextConfig
