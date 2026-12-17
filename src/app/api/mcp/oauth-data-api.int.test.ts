/**
 * Integration tests for blocking OAuth client tokens from the workspace Data
 * API and RPC (ADR-0001), over the real PostgREST of the local stack.
 *
 * Contract backend must follow (database only):
 * - A JWT with a non-empty `client_id` claim (every Supabase OAuth access
 *   token) reads no rows from `workspaces` and `workspace_members`, and
 *   `create_workspace` raises SQLSTATE 42501 before any write.
 * - Web session JWTs (no `client_id`) behave as before.
 * - The server path (`withUserDb`, claims `{sub, role}` only) is unaffected:
 *   `workspaces_get_context` over /api/mcp still answers for the same token.
 */
import { afterAll, describe, expect, it } from "vitest"
import { connectMcp, outcomeOf } from "@tests/helpers/mcp-client"
import { claimsOf, connectOAuthClient } from "@tests/helpers/oauth-client"
import { adminSql, closeAll } from "@tests/helpers/sql"
import { stack } from "@tests/helpers/supabase-env"
import { createTestUser } from "@tests/helpers/users"
import { POST } from "@/app/api/mcp/route"

afterAll(closeAll)

const WORKSPACE_NAME = "Data API fixture"

/** A member with a web session token and an OAuth client token of the same user. */
async function memberWithBothTokens() {
  const user = await createTestUser()
  const [w] = await adminSql<{ id: string }[]>`
    insert into public.workspaces (name) values (${WORKSPACE_NAME}) returning id`
  await adminSql`
    insert into public.workspace_members (workspace_id, user_id, role)
    values (${w.id}, ${user.id}, 'owner')`
  const grant = await connectOAuthClient(user)
  return {
    user,
    workspaceId: w.id,
    oauth: grant.accessToken,
    web: grant.session.accessToken,
  }
}

function rest(path: string, token: string, init: RequestInit = {}) {
  const { apiUrl, publishableKey } = stack()
  return fetch(`${apiUrl}/rest/v1${path}`, {
    ...init,
    headers: {
      apikey: publishableKey,
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      ...init.headers,
    },
  })
}

describe("OAuth client tokens and the workspace Data API", () => {
  it("the fixture token is an OAuth token (client_id) and the session is not", async () => {
    const { oauth, web } = await memberWithBothTokens()
    expect(claimsOf(oauth).client_id).toBeTruthy()
    expect(claimsOf(web).client_id).toBeUndefined()
  })

  it.each([["workspaces"], ["workspace_members"]] as const)(
    "GET /rest/v1/%s returns [] for the OAuth token and the member's rows for the web token",
    async (table) => {
      const { workspaceId, oauth, web } = await memberWithBothTokens()

      const blocked = await rest(`/${table}?select=*`, oauth)
      expect(blocked.status).toBe(200)
      expect(await blocked.json()).toEqual([])

      const allowed = await rest(`/${table}?select=*`, web)
      expect(allowed.status).toBe(200)
      const rows = (await allowed.json()) as Record<string, unknown>[]
      expect(rows).toHaveLength(1)
      expect(rows[0][table === "workspaces" ? "id" : "workspace_id"]).toBe(
        workspaceId
      )
    }
  )

  it("POST /rest/v1/rpc/create_workspace with the OAuth token fails with 42501 and creates no workspace", async () => {
    const user = await createTestUser()
    const grant = await connectOAuthClient(user)

    const res = await rest("/rpc/create_workspace", grant.accessToken, {
      method: "POST",
      body: JSON.stringify({ p_name: "Via Data API" }),
    })
    expect([401, 403]).toContain(res.status)
    expect(((await res.json()) as { code?: string }).code).toBe("42501")

    const [{ count }] = await adminSql<{ count: number }[]>`
      select count(*)::int as count from public.workspace_members
      where user_id = ${user.id}`
    expect(count).toBe(0)
  })

  it("the same user's web session token still creates a workspace through the RPC", async () => {
    const user = await createTestUser()
    const grant = await connectOAuthClient(user)

    const res = await rest("/rpc/create_workspace", grant.session.accessToken, {
      method: "POST",
      body: JSON.stringify({ p_name: "Via web session" }),
    })
    expect(res.status).toBe(200)
  })

  it("workspaces_get_context over /api/mcp still returns the context for the same OAuth token", async () => {
    const { oauth, workspaceId } = await memberWithBothTokens()
    const client = await connectMcp(POST, oauth)
    const outcome = outcomeOf(
      (await client.callTool({
        name: "workspaces_get_context",
        arguments: {},
      })) as never
    )
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(JSON.stringify(outcome.data)).toContain(workspaceId)
  })
})
