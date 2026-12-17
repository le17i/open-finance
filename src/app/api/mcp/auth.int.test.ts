/**
 * Integration tests for the MCP endpoint's guards (ADR-0001, Phase 4, sections
 * 4.4 and 5), against the local Supabase stack. The LLM client is simulated:
 * it registers, runs the OAuth code flow with a real user and calls the route
 * with the token (`tests/helpers/oauth-client.ts`, `tests/helpers/mcp-client.ts`).
 *
 * Contract backend must follow:
 * - `src/app/api/mcp/route.ts` exports `POST`, `GET` and `DELETE`
 *   (`(request: Request) => Promise<Response>`); all three are the handler
 *   built by `createMcpHandler` from `src/server/mcp/server.ts`, composed with
 *   `tools` from `@/server/mcp/registry`, `authenticate` (`getSession({
 *   bearerToken })` then `workspaces.getCtx`), `authorize` (`workspaces.
 *   requirePermission(ctx.role, permission)`) and
 *   `resourceMetadataUrl = ${NEXT_PUBLIC_SITE_URL}/api/mcp/oauth-protected-resource`.
 * - Unauthenticated (no header, wrong scheme, bad, web, signed-out or revoked
 *   token): HTTP 401, `WWW-Authenticate: Bearer resource_metadata="<url>"`, for
 *   every JSON-RPC method; no tool runs.
 * - Tool failures are results with `isError: true` and one text content holding
 *   `{ "code", "message" }` (HTTP 200): `no_membership`, `forbidden`,
 *   `invalid_input`, `internal_error`. Guard order: authenticate, no_membership,
 *   permission, input validation, handler.
 * - The only fake is the registry: the fixture tools below stand in for the
 *   feature tools that arrive in the next small PR.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import {
  callToolRaw,
  connectMcp,
  MCP_URL,
  outcomeOf,
  postJsonRpc,
} from "@tests/helpers/mcp-client"
import {
  connectOAuthClient,
  revokeGrant,
  signOutOnServer,
} from "@tests/helpers/oauth-client"
import { withAlteredSignature } from "@tests/helpers/cookie-client"
import { adminSql, closeAll } from "@tests/helpers/sql"
import {
  createTestUser,
  signInTestUser,
  type TestUser,
} from "@tests/helpers/users"
import { getCtx } from "@/features/workspaces"
import type { Role } from "@/features/workspaces"
import { getSession } from "@/server/auth"
import { POST } from "./route"

const toolRan = vi.hoisted(() => vi.fn())

vi.mock("@/server/mcp/registry", async () => {
  const { z } = await import("zod")
  const { ok } = await import("@/lib/result")
  const annotations = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  }
  return {
    tools: [
      {
        name: "fixture_whoami",
        title: "Who am I",
        description: "Fixture: the context the caller acts with.",
        inputSchema: z.object({}),
        permission: "workspace:read",
        annotations,
        handler: async (ctx: {
          userId: string
          workspaceId: string
          role: string
        }) => {
          toolRan("fixture_whoami")
          return ok({
            userId: ctx.userId,
            workspaceId: ctx.workspaceId,
            role: ctx.role,
          })
        },
      },
      {
        name: "fixture_manage",
        title: "Manage",
        description: "Fixture: needs workspace:manage.",
        inputSchema: z.object({}),
        permission: "workspace:manage",
        annotations,
        handler: async () => {
          toolRan("fixture_manage")
          return ok({ managed: true })
        },
      },
      {
        name: "fixture_echo",
        title: "Echo",
        description: "Fixture: echoes a short text.",
        inputSchema: z.object({ text: z.string().max(10) }),
        permission: "workspace:read",
        annotations,
        handler: async (_ctx: unknown, input: { text: string }) => {
          toolRan("fixture_echo")
          return ok({ text: input.text })
        },
      },
    ],
  }
})

afterAll(closeAll)
beforeEach(() => toolRan.mockClear())

const CHALLENGE = `Bearer resource_metadata="http://localhost:3000/api/mcp/oauth-protected-resource"`

async function withWorkspace(
  user: TestUser,
  role: Role = "owner",
  workspaceId?: string
) {
  let wid = workspaceId
  if (!wid) {
    const [w] = await adminSql<{ id: string }[]>`
      insert into public.workspaces (name) values ('MCP test') returning id`
    wid = w.id
  }
  await adminSql`
    insert into public.workspace_members (workspace_id, user_id, role)
    values (${wid}, ${user.id}, ${role})`
  return wid
}

/** A user the simulated LLM client is connected for, with the role in a new workspace. */
async function connectedUser(role?: Role) {
  const user = await createTestUser()
  const workspaceId = role ? await withWorkspace(user, role) : undefined
  const grant = await connectOAuthClient(user)
  return { user, workspaceId, grant }
}

function expectChallenge(response: Response) {
  expect(response.status).toBe(401)
  expect(response.headers.get("www-authenticate")).toBe(CHALLENGE)
}

async function bearerTokens(): Promise<[string, string | undefined][]> {
  const web = (await signInTestUser(await createTestUser())).accessToken
  const signedOut = await connectOAuthClient(await createTestUser())
  await signOutOnServer(signedOut.session, "global")
  const revoked = await connectOAuthClient(await createTestUser())
  await revokeGrant(revoked.session, revoked.clientId)
  const valid = await connectOAuthClient(await createTestUser())
  // Flip the first signature character: the last one has unused bits and may decode to the same signature.
  const altered = withAlteredSignature(valid.accessToken)
  return [
    ["no Authorization header", undefined],
    ["a token that is not a JWT", "not-a-token"],
    ["a web session token (T-18)", web],
    ["a signed-out OAuth token (T-20)", signedOut.accessToken],
    ["a revoked OAuth token (T-20)", revoked.accessToken],
    ["an OAuth token with an altered signature", altered],
  ]
}

describe("MCP endpoint: authentication", () => {
  it("AC-17: missing, invalid, web, signed-out and revoked tokens return 401 with the resource_metadata challenge and no tool runs", async () => {
    for (const [, token] of await bearerTokens()) {
      const response = await callToolRaw(POST, token, "fixture_whoami")
      expectChallenge(response)
    }
    expect(toolRan).not.toHaveBeenCalled()
  })

  it("AC-17: every JSON-RPC method is guarded, not only tools/call", async () => {
    const methods = [
      {
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "qa", version: "1" },
        },
      },
      { method: "tools/list" },
      { method: "ping" },
    ]
    for (const body of methods) {
      expectChallenge(await postJsonRpc(POST, undefined, body))
    }
  })

  it("AC-17: a non-Bearer scheme returns 401 with the challenge", async () => {
    const response = await POST(
      new Request(MCP_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          authorization: "Basic dXNlcjpwYXNz",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      })
    )
    expectChallenge(response)
  })

  it("AC-17: the 401 body does not reveal why the token was rejected", async () => {
    const bodies = new Set<string>()
    for (const [, token] of await bearerTokens()) {
      const response = await callToolRaw(POST, token, "fixture_whoami")
      bodies.add(await response.text())
    }
    expect(bodies.size).toBe(1)
  })

  it("T-18: a web session token is rejected on /api/mcp even for a user with a workspace", async () => {
    const user = await createTestUser()
    await withWorkspace(user)
    const web = await signInTestUser(user)
    expectChallenge(await callToolRaw(POST, web.accessToken, "fixture_whoami"))
    expect(toolRan).not.toHaveBeenCalled()
  })

  it("AC-16: an OAuth client token works through the SDK client and the tool runs as the same user, workspace and role as getCtx", async () => {
    const { user, workspaceId, grant } = await connectedUser("admin")
    const client = await connectMcp(POST, grant.accessToken)
    const outcome = outcomeOf(
      (await client.callTool({
        name: "fixture_whoami",
        arguments: {},
      })) as never
    )
    const session = await getSession({ bearerToken: grant.accessToken })
    expect(session.ok).toBe(true)
    if (!session.ok) return
    const ctx = await getCtx(session.data)
    expect(ctx.ok).toBe(true)
    expect(outcome).toEqual({
      ok: true,
      data: { userId: user.id, workspaceId, role: "admin" },
    })
    if (ctx.ok) expect(ctx.data.workspaceId).toBe(workspaceId)
    await client.close()
  })

  it("BR-5: the role is read from the database on every call, not from the token", async () => {
    const { user, grant } = await connectedUser("owner")
    const client = await connectMcp(POST, grant.accessToken)
    const call = async () =>
      outcomeOf(
        (await client.callTool({
          name: "fixture_whoami",
          arguments: {},
        })) as never
      )
    expect(await call()).toMatchObject({ ok: true, data: { role: "owner" } })
    // The last-owner trigger needs a second owner before this one can be demoted.
    const other = await createTestUser()
    await adminSql`
      insert into public.workspace_members (workspace_id, user_id, role)
      select workspace_id, ${other.id}, 'owner' from public.workspace_members
      where user_id = ${user.id}`
    await adminSql`
      update public.workspace_members set role = 'viewer' where user_id = ${user.id}`
    expect(await call()).toMatchObject({ ok: true, data: { role: "viewer" } })
    await client.close()
  })

  it("AC-14: user B's token never returns user A's workspace", async () => {
    const a = await connectedUser("owner")
    const b = await connectedUser("owner")
    const clientB = await connectMcp(POST, b.grant.accessToken)
    const outcome = outcomeOf(
      (await clientB.callTool({
        name: "fixture_whoami",
        arguments: {},
      })) as never
    )
    expect(outcome).toMatchObject({
      ok: true,
      data: { userId: b.user.id, workspaceId: b.workspaceId },
    })
    expect(JSON.stringify(outcome)).not.toContain(a.workspaceId)
    await clientB.close()
  })

  it("T-20: a token that worked stops working after the grant is revoked", async () => {
    const { grant } = await connectedUser("owner")
    expect(
      (await callToolRaw(POST, grant.accessToken, "fixture_whoami")).status
    ).toBe(200)
    await revokeGrant(grant.session, grant.clientId)
    expectChallenge(
      await callToolRaw(POST, grant.accessToken, "fixture_whoami")
    )
  })
})

describe("MCP endpoint: guards after authentication", () => {
  it("AC-12: a user with no workspace gets no_membership and no tool runs", async () => {
    const { grant } = await connectedUser()
    const client = await connectMcp(POST, grant.accessToken)
    for (const name of ["fixture_whoami", "fixture_manage", "fixture_echo"]) {
      const result = await client.callTool({ name, arguments: { text: "hi" } })
      expect(outcomeOf(result as never)).toEqual({
        ok: false,
        code: "no_membership",
      })
      // The message tells the LLM (and so the user) what to do next.
      const text = (result as { content: { text: string }[] }).content[0].text
      expect(JSON.parse(text).message).toBe(
        "Finish setting up your workspace in the app."
      )
    }
    expect(toolRan).not.toHaveBeenCalled()
    await client.close()
  })

  it.each([
    ["owner", { ok: true, data: { managed: true } }],
    ["admin", { ok: false, code: "forbidden" }],
    ["viewer", { ok: false, code: "forbidden" }],
  ] as const)(
    "AC-18: a %s calling a tool that needs workspace:manage gets the matching outcome",
    async (role, expected) => {
      const { grant } = await connectedUser(role)
      const client = await connectMcp(POST, grant.accessToken)
      const result = await client.callTool({
        name: "fixture_manage",
        arguments: {},
      })
      expect(outcomeOf(result as never)).toEqual(expected)
      expect(toolRan).toHaveBeenCalledTimes(expected.ok ? 1 : 0)
      await client.close()
    }
  )

  it("AC-18: forbidden is a tool error on a 200 response, distinct from the 401 for unauthenticated", async () => {
    const { grant } = await connectedUser("viewer")
    const forbidden = await callToolRaw(
      POST,
      grant.accessToken,
      "fixture_manage"
    )
    expect(forbidden.status).toBe(200)
    expect(forbidden.headers.get("www-authenticate")).toBeNull()
    const unauthenticated = await callToolRaw(
      POST,
      "not-a-token",
      "fixture_manage"
    )
    expect(unauthenticated.status).toBe(401)
  })

  it("AC-18: a viewer can still call a tool that needs workspace:read", async () => {
    const { grant } = await connectedUser("viewer")
    const client = await connectMcp(POST, grant.accessToken)
    const result = await client.callTool({
      name: "fixture_whoami",
      arguments: {},
    })
    expect(outcomeOf(result as never)).toMatchObject({
      ok: true,
      data: { role: "viewer" },
    })
    await client.close()
  })

  it("AC-18: a viewer with invalid input gets forbidden first, input is not even looked at", async () => {
    const { grant } = await connectedUser("viewer")
    const client = await connectMcp(POST, grant.accessToken)
    const result = await client.callTool({
      name: "fixture_manage",
      arguments: { junk: 1 },
    })
    expect(outcomeOf(result as never)).toEqual({ ok: false, code: "forbidden" })
    await client.close()
  })

  it("T-18: invalid tool input returns invalid_input and the handler does not run", async () => {
    const { grant } = await connectedUser("owner")
    const client = await connectMcp(POST, grant.accessToken)
    const result = await client.callTool({
      name: "fixture_echo",
      arguments: { text: "this text is far too long" },
    })
    expect(outcomeOf(result as never)).toEqual({
      ok: false,
      code: "invalid_input",
    })
    expect(toolRan).not.toHaveBeenCalled()
    await client.close()
  })

  it("AC-16: tools/list shows each tool's description and annotations", async () => {
    const { grant } = await connectedUser("owner")
    const client = await connectMcp(POST, grant.accessToken)
    const { tools } = await client.listTools()
    const whoami = tools.find((t) => t.name === "fixture_whoami")
    expect(whoami?.description).toBe(
      "Fixture: the context the caller acts with."
    )
    expect(whoami?.annotations).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    })
    await client.close()
  })

  it("AC-12: a user with no workspace can still list tools", async () => {
    const { grant } = await connectedUser()
    const client = await connectMcp(POST, grant.accessToken)
    expect((await client.listTools()).tools.length).toBeGreaterThan(0)
    await client.close()
  })
})
