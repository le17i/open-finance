import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // pino writes to stdout with Node streams; keep it out of the bundle.
  serverExternalPackages: ["pino"],
}

export default nextConfig
