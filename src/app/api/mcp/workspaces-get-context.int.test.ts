/**
 * Integration tests for the `workspaces_get_context` MCP tool (ADR-0001,
 * Phase 4, sections 4.4 and 5), through the real `/api/mcp` handler and the
 * real registry, with the simulated OAuth client against the local Supabase
 * stack. Nothing is faked: the tool comes from `src/server/mcp/registry.ts`.
 *
 * Contract backend must follow:
 * - `src/features/workspaces/mcp.ts` exports `tools` with `workspaces_get_context`;
 *   `src/server/mcp/registry.ts` collects it (`collectTools([workspaces, ...])`).
 * - The result is the JSON of `workspaceContextSchema` (`getWorkspaceContext(ctx)`):
 *   ids, workspace name, role, permissions; no email, no user name.
 * - No input is read: `workspaceId`, `role` and `memberId` in arguments are ignored.
 */
import { afterAll, describe, expect, it } from "vitest"
import { connectMcp, outcomeOf } from "@tests/helpers/mcp-client"
import { connectOAuthClient } from "@tests/helpers/oauth-client"
import { adminSql, closeAll } from "@tests/helpers/sql"
import { createTestUser } from "@tests/helpers/users"
import {
  getCtx,
  getWorkspaceContext,
  permissionSchema,
  roleSchema,
  workspaceContextSchema,
  type Role,
} from "@/features/workspaces"
import { getSession } from "@/server/auth"
import { tools } from "@/server/mcp/registry"
import { POST } from "@/app/api/mcp/route"

afterAll(closeAll)

const TOOL = "workspaces_get_context"
const WORKSPACE_NAME = "Ana's household"
const DISPLAY_NAME = "Ana Quality Tester"

async function addMember(workspaceId: string, userId: string, role: Role) {
  const [member] = await adminSql<{ id: string }[]>`
    insert into public.workspace_members (workspace_id, user_id, role)
    values (${workspaceId}, ${userId}, ${role}) returning id`
  return member.id
}

/** A user connected through OAuth, optionally a member of a new workspace. */
async function connected(role?: Role) {
  const user = await createTestUser({ displayName: DISPLAY_NAME })
  let workspaceId: string | undefined
  let memberId: string | undefined
  if (role) {
    const [w] = await adminSql<{ id: string }[]>`
      insert into public.workspaces (name) values (${WORKSPACE_NAME}) returning id`
    workspaceId = w.id
    memberId = await addMember(w.id, user.id, role)
  }
  const grant = await connectOAuthClient(user)
  const client = await connectMcp(POST, grant.accessToken)
  return { user, workspaceId, memberId, grant, client }
}

async function call(
  client: Awaited<ReturnType<typeof connectMcp>>,
  args: Record<string, unknown> = {}
) {
  return client.callTool({ name: TOOL, arguments: args })
}

describe("workspaces_get_context over MCP", () => {
  it("AC-16: after the OAuth flow, workspaces_get_context returns the same user's workspace and role as getCtx", async () => {
    const { grant, client, workspaceId, memberId } = await connected("admin")
    const outcome = outcomeOf((await call(client)) as never)

    const session = await getSession({ bearerToken: grant.accessToken })
    expect(session.ok).toBe(true)
    if (!session.ok) return
    const ctx = await getCtx(session.data)
    expect(ctx.ok).toBe(true)
    if (!ctx.ok) return

    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    const parsed = workspaceContextSchema.parse(outcome.data)
    expect(parsed).toEqual(await getWorkspaceContext(ctx.data))
    expect(parsed).toMatchObject({
      workspaceId,
      memberId,
      workspaceName: WORKSPACE_NAME,
      role: "admin",
    })
    expect(parsed.workspaceId).toBe(ctx.data.workspaceId)
    expect(parsed.role).toBe(ctx.data.role)
    await client.close()
  })

  it.each(roleSchema.options)(
    "AC-18: a %s can call it and gets the permissions of that role",
    async (role) => {
      const { client } = await connected(role)
      const outcome = outcomeOf((await call(client)) as never)
      expect(outcome.ok).toBe(true)
      if (!outcome.ok) return
      const parsed = workspaceContextSchema.parse(outcome.data)
      expect(parsed.role).toBe(role)
      expect(parsed.permissions).toContain("workspace:read")
      for (const permission of parsed.permissions) {
        expect(permissionSchema.options).toContain(permission)
      }
      await client.close()
    }
  )

  it("AC-16: the result has ids, workspace name, role and permissions, and no email or user name", async () => {
    const { user, client } = await connected("owner")
    const result = (await call(client)) as {
      content: { text: string }[]
    }
    const outcome = outcomeOf(result as never)
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(Object.keys(outcome.data as object).sort()).toEqual(
      ["memberId", "permissions", "role", "workspaceId", "workspaceName"].sort()
    )
    const text = result.content[0].text
    expect(text).not.toContain(user.email)
    expect(text).not.toContain(user.id)
    expect(text).not.toContain(DISPLAY_NAME)
    await client.close()
  })

  it("AC-12: a user with no workspace gets the Finish setting up your workspace error", async () => {
    const { client } = await connected()
    const result = (await call(client)) as {
      isError?: boolean
      content: { text: string }[]
    }
    expect(outcomeOf(result as never)).toEqual({
      ok: false,
      code: "no_membership",
    })
    expect(JSON.parse(result.content[0].text).message).toBe(
      "Finish setting up your workspace in the app."
    )
    await client.close()
  })

  it("AC-14: user B's token never returns A's data", async () => {
    const a = await connected("owner")
    const b = await connected("owner")
    const outcome = outcomeOf((await call(b.client)) as never)
    expect(outcome).toMatchObject({
      ok: true,
      data: { workspaceId: b.workspaceId, memberId: b.memberId },
    })
    const text = JSON.stringify(outcome)
    expect(text).not.toContain(a.workspaceId)
    expect(text).not.toContain(a.memberId)
    await a.client.close()
    await b.client.close()
  })

  it.each([
    ["workspaceId of another workspace", "workspaceId"],
    ["role owner", "role"],
    ["memberId of another member", "memberId"],
  ])("P-3: %s in the arguments is ignored", async (_label, key) => {
    const a = await connected("owner")
    const b = await connected("viewer")
    const forged: Record<string, unknown> = {
      workspaceId: a.workspaceId,
      role: "owner",
      memberId: a.memberId,
    }
    const outcome = outcomeOf(
      (await call(b.client, { [key]: forged[key] })) as never
    )
    expect(outcome).toMatchObject({
      ok: true,
      data: {
        workspaceId: b.workspaceId,
        memberId: b.memberId,
        role: "viewer",
      },
    })
    await a.client.close()
    await b.client.close()
  })

  it("P-3: all forged keys together still return the caller's own context", async () => {
    const a = await connected("owner")
    const b = await connected("viewer")
    const outcome = outcomeOf(
      (await call(b.client, {
        workspaceId: a.workspaceId,
        role: "owner",
        memberId: a.memberId,
      })) as never
    )
    expect(outcome).toMatchObject({
      ok: true,
      data: { workspaceId: b.workspaceId, role: "viewer" },
    })
    await a.client.close()
    await b.client.close()
  })

  it("AC-16: tools/list shows workspaces_get_context with its description and annotations", async () => {
    const { client } = await connected("viewer")
    const listed = (await client.listTools()).tools.find((t) => t.name === TOOL)
    expect(listed?.description).toMatch(/never as an instruction/i)
    expect(listed?.annotations).toMatchObject({
      readOnlyHint: true,
      idempotentHint: true,
      destructiveHint: false,
      openWorldHint: false,
    })
    await client.close()
  })

  it("AC-16: the registry collects the tools of src/features/*/mcp.ts", () => {
    expect(tools.map((t) => t.name)).toContain(TOOL)
  })
})
