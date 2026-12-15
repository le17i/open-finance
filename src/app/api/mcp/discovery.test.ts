/**
 * The RFC 9728 well-known paths (ADR-0001, section 4.4) reach the discovery
 * route through rewrites in `next.config.ts`: Route Handlers are allowed only at
 * fixed places (docs/ARCHITECTURE.md, section 5), so no route lives under
 * `.well-known`. Backend adds `rewrites()` returning (or including in
 * `beforeFiles`) these two entries.
 */
import { describe, expect, it } from "vitest"
import nextConfig from "../../../../next.config"

type Rewrite = { source: string; destination: string }

async function allRewrites(): Promise<Rewrite[]> {
  const result = await nextConfig.rewrites?.()
  if (!result) return []
  if (Array.isArray(result)) return result
  return [
    ...(result.beforeFiles ?? []),
    ...(result.afterFiles ?? []),
    ...(result.fallback ?? []),
  ]
}

describe("well-known discovery paths", () => {
  it.each([
    "/.well-known/oauth-protected-resource/api/mcp",
    "/.well-known/oauth-protected-resource",
  ])("AC-17: %s is served by the discovery route", async (source) => {
    expect(await allRewrites()).toContainEqual({
      source,
      destination: "/api/mcp/oauth-protected-resource",
    })
  })
})
