/**
 * Unit tests for the Next.js proxy (ADR-0001, Phase 3, decision 6 and T-6).
 *
 * Contract backend must follow:
 * - `src/proxy.ts` exports `proxy(request: NextRequest): Promise<NextResponse>`
 *   and `config.matcher` (static assets excluded).
 * - Session refresh lives in the lib layer: `updateSession(request)` from
 *   `@/lib/supabase/proxy` returns `{ user: { id } | null, response }`, where
 *   `response` carries the refreshed cookies and `user` is verified with
 *   `getUser()`. The proxy only calls it, then redirects or returns `response`.
 * - Public paths (no redirect): `/`, `/sign-in`, `/auth/callback` and the
 *   MCP route `/api/mcp` (it answers its own 401 challenge).
 * - Anonymous users on any other path are redirected (307) to
 *   `/sign-in?next=<path+query>` on the same origin. `next` is included only
 *   when the original path starts with a single `/` and contains no backslash
 *   and no encoded slash or backslash (`%2f`, `%5c`, any case); otherwise the
 *   redirect goes to plain `/sign-in`.
 * - The proxy never touches the database.
 */
import { readFileSync } from "node:fs"
import { NextRequest, NextResponse } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const updateSession = vi.fn()
const getDb = vi.fn()

vi.mock("@/lib/supabase/proxy", () => ({
  updateSession: (...args: unknown[]) => updateSession(...args),
}))
vi.mock("@/server/db/client", () => ({
  getDb: (...args: unknown[]) => getDb(...args),
}))
vi.mock("@/server/db/with-user-db", () => ({
  withUserDb: (...args: unknown[]) => getDb(...args),
}))

import { config, proxy } from "./proxy"

const ORIGIN = "http://localhost:3000"

function anonymous() {
  updateSession.mockImplementation(async () => ({
    user: null,
    response: NextResponse.next(),
  }))
}

function signedIn() {
  updateSession.mockImplementation(async () => ({
    user: { id: "u-1" },
    response: NextResponse.next({ headers: { "x-refreshed": "1" } }),
  }))
}

function run(path: string) {
  return proxy(new NextRequest(`${ORIGIN}${path}`))
}

function location(res: NextResponse): URL | null {
  const l = res.headers.get("location")
  return l ? new URL(l) : null
}

beforeEach(() => {
  updateSession.mockReset()
  getDb.mockReset()
})

describe("proxy: anonymous users on protected paths", () => {
  it("T-6: redirects to /sign-in keeping the path and query as `next`", async () => {
    anonymous()
    const res = await run("/budgets?month=2026-01")
    expect(res.status).toBe(307)
    const to = location(res)!
    expect(to.origin).toBe(ORIGIN)
    expect(to.pathname).toBe("/sign-in")
    expect(to.searchParams.get("next")).toBe("/budgets?month=2026-01")
  })

  it("T-6: redirects the onboarding route too", async () => {
    anonymous()
    const to = location(await run("/onboarding"))!
    expect(to.pathname).toBe("/sign-in")
    expect(to.searchParams.get("next")).toBe("/onboarding")
  })

  it.each([
    ["a protocol-relative", "//evil.example/x"],
    ["a backslash", "/\\evil.example"],
    ["an encoded slash", "/%2Fevil.example"],
    ["an encoded double slash", "/%2f%2fevil.example"],
    ["an encoded backslash", "/%5Cevil.example"],
    ["a lower case encoded backslash", "/%5cevil.example"],
    ["a mid-path encoded slash", "/a/%2f%2fevil.example"],
  ])(
    "T-6: %s path is redirected to /sign-in without a return path",
    async (_name, path) => {
      anonymous()
      const res = await run(path)
      expect(res.status).toBe(307)
      const to = location(res)!
      expect(to.origin).toBe(ORIGIN)
      expect(to.pathname).toBe("/sign-in")
      expect(to.searchParams.has("next")).toBe(false)
    }
  )

  it("T-6: the redirect never leaves the app origin", async () => {
    anonymous()
    for (const p of ["/a", "//evil.example", "/%2Fevil.example", "/\\x"]) {
      expect(location(await run(p))!.origin).toBe(ORIGIN)
    }
  })
})

describe("proxy: public paths and signed-in users", () => {
  it.each(["/", "/sign-in", "/auth/callback", "/api/mcp"])(
    "T-6: %s is public for anonymous users",
    async (path) => {
      anonymous()
      const res = await run(path)
      expect(res.headers.get("location")).toBeNull()
      expect(res.status).toBe(200)
    }
  )

  it.each([
    "/api/mcp/oauth-protected-resource",
    "/.well-known/oauth-protected-resource",
    "/.well-known/oauth-protected-resource/api/mcp",
  ])(
    "AC-17: the discovery path %s is public for anonymous users",
    async (path) => {
      anonymous()
      const res = await run(path)
      expect(res.headers.get("location")).toBeNull()
      expect(res.status).toBe(200)
    }
  )

  it("decision 6: a signed-in user passes and receives the refreshed-session response", async () => {
    signedIn()
    const res = await run("/budgets")
    expect(res.headers.get("location")).toBeNull()
    expect(res.headers.get("x-refreshed")).toBe("1")
  })

  it("decision 6: the session is refreshed on every matched request, public paths included", async () => {
    anonymous()
    await run("/")
    await run("/budgets")
    expect(updateSession).toHaveBeenCalledTimes(2)
  })

  it("matcher excludes static assets", () => {
    const matcher = JSON.stringify(config.matcher)
    expect(matcher).toContain("_next/static")
    expect(matcher).toContain("_next/image")
  })
})

describe("proxy: no data access", () => {
  it("decision 6: no database client is opened for any path or user", async () => {
    anonymous()
    await run("/budgets")
    signedIn()
    await run("/budgets")
    await run("/auth/callback")
    expect(getDb).not.toHaveBeenCalled()
  })

  it("decision 6: proxy.ts imports nothing from the database, features or server layers", () => {
    const source = readFileSync(`${import.meta.dirname}/proxy.ts`, "utf8")
    const imports = [...source.matchAll(/from\s+["']([^"']+)["']/g)].map(
      (m) => m[1]
    )
    for (const spec of imports) {
      expect(spec).not.toMatch(/^@\/(db|server|features)|drizzle|postgres/)
    }
  })
})
