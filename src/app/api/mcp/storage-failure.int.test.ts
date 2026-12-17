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
 */
import { afterAll, describe, expect, it, vi } from "vitest"
import { MCP_URL, callToolRaw } from "@tests/helpers/mcp-client"
import { connectOAuthClient } from "@tests/helpers/oauth-client"
import { closeAll } from "@tests/helpers/sql"
import { createTestUser } from "@tests/helpers/users"
import type * as Workspaces from "@/features/workspaces"

const failing = vi.hoisted(() => ({ on: false }))

vi.mock("@/features/workspaces", async (importOriginal) => {
  const original = await importOriginal<typeof Workspaces>()
  return {
    ...original,
    getCtx: (...args: Parameters<typeof original.getCtx>) => {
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
