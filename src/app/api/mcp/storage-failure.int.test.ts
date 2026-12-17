/**
 * Integration tests for two MCP route behaviours found in review, against the local
 * Supabase stack (token verification is real; only the membership query is made to fail).
 *
 * Contract:
 * - A valid token whose workspace lookup (`getCtx`) throws is a server failure, not an
 *   authentication failure: HTTP 500 with the fixed JSON body, no `WWW-Authenticate`, and
 *   no text of the error. Explicit `unauthenticated` results keep the 401 challenge.
 * - `GET /api/mcp` with a valid token answers 405 with `Allow: POST` and opens no stream.
 *   An unauthenticated GET still gets the 401 challenge. `DELETE` is not specified here.
 * - A lookup failure on GET answers the same fixed 500 as POST. The request is
 *   authenticated once: a retry inside the route would let a later success open a stream.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { MCP_URL, callToolRaw } from "@tests/helpers/mcp-client"
import { connectOAuthClient } from "@tests/helpers/oauth-client"
import { closeAll } from "@tests/helpers/sql"
import { createTestUser } from "@tests/helpers/users"
import type * as Workspaces from "@/features/workspaces"

// `on` fails every lookup; `once` fails only the next one (a transient storage failure).
const failing = vi.hoisted(() => ({ on: false, once: false, calls: 0 }))

vi.mock("@/features/workspaces", async (importOriginal) => {
  const original = await importOriginal<typeof Workspaces>()
  return {
    ...original,
    getCtx: (...args: Parameters<typeof original.getCtx>) => {
      failing.calls += 1
      if (failing.once) {
        failing.once = false
        throw new Error("membership query failed: db.internal")
      }
      if (failing.on) throw new Error("membership query failed: db.internal")
      return original.getCtx(...args)
    },
  }
})

import { GET, POST } from "./route"

afterAll(closeAll)

const CHALLENGE = `Bearer resource_metadata="http://localhost:3000/api/mcp/oauth-protected-resource"`

function get(token?: string) {
  return GET(
    new Request(MCP_URL, {
      method: "GET",
      headers: {
        accept: "text/event-stream",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    })
  )
}

describe("MCP route: workspace lookup failure", () => {
  it("AC-17: a valid token with a failing membership query returns a fixed 500, not the 401 challenge", async () => {
    const { accessToken } = await connectOAuthClient(await createTestUser())
    failing.on = true
    try {
      const response = await callToolRaw(POST, accessToken, "fixture_whoami")
      expect(response.status).toBe(500)
      expect(response.headers.get("www-authenticate")).toBeNull()
      const body = await response.text()
      expect(JSON.parse(body)).toEqual({
        error: "internal_error",
        error_description: "Something went wrong. Try again later.",
      })
      expect(body).not.toContain("db.internal")
    } finally {
      failing.on = false
    }
  })

  it("AC-17: an invalid token still gets the 401 challenge while the lookup is failing", async () => {
    failing.on = true
    try {
      const response = await callToolRaw(POST, "not-a-token", "fixture_whoami")
      expect(response.status).toBe(401)
      expect(response.headers.get("www-authenticate")).toBe(CHALLENGE)
    } finally {
      failing.on = false
    }
  })
})

describe("MCP route: GET", () => {
  beforeEach(() => {
    failing.on = false
    failing.once = false
    failing.calls = 0
  })

  it("AC-17: GET with a failing lookup returns the fixed 500 and never reaches the transport on a later success", async () => {
    const { accessToken } = await connectOAuthClient(await createTestUser())
    failing.calls = 0
    failing.once = true // the first lookup throws, any second one would succeed
    const response = await get(accessToken)
    expect(response.status).toBe(500)
    expect(response.headers.get("www-authenticate")).toBeNull()
    expect(response.headers.get("content-type") ?? "").not.toContain(
      "text/event-stream"
    )
    const body = await response.text()
    expect(JSON.parse(body)).toEqual({
      error: "internal_error",
      error_description: "Something went wrong. Try again later.",
    })
    expect(body).not.toContain("db.internal")
    expect(failing.calls).toBe(1)
  })

  it("AC-17: GET with a valid token looks the workspace up exactly once", async () => {
    const { accessToken } = await connectOAuthClient(await createTestUser())
    failing.calls = 0
    await get(accessToken)
    expect(failing.calls).toBe(1)
  })

  it("AC-17: GET with a valid token returns 405 with Allow: POST and no stream", async () => {
    const { accessToken } = await connectOAuthClient(await createTestUser())
    const response = await get(accessToken)
    expect(response.status).toBe(405)
    expect(response.headers.get("allow")).toBe("POST")
    expect(response.headers.get("content-type") ?? "").not.toContain(
      "text/event-stream"
    )
  })

  it("AC-17: GET without a token still returns the 401 challenge", async () => {
    const response = await get()
    expect(response.status).toBe(401)
    expect(response.headers.get("www-authenticate")).toBe(CHALLENGE)
  })
})
