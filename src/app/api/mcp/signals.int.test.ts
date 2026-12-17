/**
 * Observability signals of the MCP endpoint (ADR-0001, section 8.1), through the real
 * `/api/mcp` handler, the real `workspaces_get_context` tool, the simulated OAuth client and
 * the local Supabase stack. Only the observability door (ADR-0002) is replaced by its fake.
 *
 * Contract observability must follow:
 * - `getSession` (`src/server/auth/session.ts`) rejecting a token: `warn` `auth.ctx.rejected`,
 *   `actor.type = "system"`, `data = { code: "unauthenticated", channel: "mcp" }`, inside a
 *   span `auth.get_ctx`, and `auth_ctx_rejected_total{code,channel}` + 1. `channel` is `mcp`
 *   for a bearer token and `web` for a cookie session.
 * - `workspaces.getCtx` finding no membership: the same event with `code = "no_membership"`,
 *   `actor = { type: "user", id: userId }`, `channel = "mcp"` when the session has a `clientId`.
 * - The MCP route's `authorize` denying a permission: `warn` `auth.permission.denied`,
 *   `actor = { type: "user", id: userId }`, `data = { role, permission, workspaceId, memberId,
 *   channel: "mcp" }` and `auth_permission_denied_total{channel}` + 1.
 * - `workspaces_get_context` ok: `mcp.tool.called` (see `src/server/mcp/signals.test.ts`) and
 *   a span `mcp.workspaces_get_context`; the log has `data.clientId` and `actor.id = userId`.
 * - No workspace name, display name, email or token in anything captured.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { callToolRaw, connectMcp } from "@tests/helpers/mcp-client"
import { connectOAuthClient } from "@tests/helpers/oauth-client"
import {
  countersOf,
  expectAllowlisted,
  expectNoPersonalData,
  logsOf,
} from "@tests/helpers/signals"
import { adminSql, closeAll } from "@tests/helpers/sql"
import { createTestUser } from "@tests/helpers/users"
import type { Role } from "@/features/workspaces"
import type * as Registry from "@/server/mcp/registry"

const fake = await vi.hoisted(async () => {
  const { createFakeObservability } = await import("@/server/observability")
  return createFakeObservability()
})
vi.mock("@/server/observability", () => fake.module)

vi.mock("@/server/mcp/registry", async (importOriginal) => {
  const original = await importOriginal<typeof Registry>()
  const { z } = await import("zod")
  const { ok } = await import("@/lib/result")
  return {
    tools: [
      ...original.tools,
      {
        name: "fixture_manage",
        title: "Manage",
        description: "Fixture: needs workspace:manage.",
        inputSchema: z.object({}),
        permission: "workspace:manage",
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
        handler: async () => ok({ done: true }),
      },
    ],
  }
})

import { POST } from "./route"

afterAll(closeAll)
beforeEach(() => fake.reset())

const WORKSPACE_NAME = "Ana's household"
const DISPLAY_NAME = "Ana Quality Tester"

async function connected(role?: Role) {
  const user = await createTestUser({ displayName: DISPLAY_NAME })
  let workspaceId: string | undefined
  let memberId: string | undefined
  if (role) {
    const [w] = await adminSql<{ id: string }[]>`
      insert into public.workspaces (name) values (${WORKSPACE_NAME}) returning id`
    workspaceId = w.id
    const [m] = await adminSql<{ id: string }[]>`
      insert into public.workspace_members (workspace_id, user_id, role)
      values (${w.id}, ${user.id}, ${role}) returning id`
    memberId = m.id
  }
  const grant = await connectOAuthClient(user)
  fake.reset()
  return { user, workspaceId, memberId, grant }
}

describe("MCP endpoint rejections", () => {
  it.each([
    ["no token", undefined],
    ["a token that is not a JWT", "not-a-token"],
  ])(
    "section 8.1: %s logs auth.ctx.rejected unauthenticated on the mcp channel and counts the 401",
    async (_label, token) => {
      const response = await callToolRaw(POST, token, "workspaces_get_context")
      expect(response.status).toBe(401)
      expect(countersOf(fake, "mcp_requests_total")).toEqual([
        { outcome: "unauthenticated" },
      ])
      expect(logsOf(fake, "mcp.request.rejected")).toMatchObject([
        { level: "warn", data: { code: "unauthenticated" } },
      ])
      if (token !== undefined) {
        expect(logsOf(fake, "auth.ctx.rejected")).toMatchObject([
          {
            level: "warn",
            actor: { type: "system" },
            data: { code: "unauthenticated", channel: "mcp" },
          },
        ])
        expect(countersOf(fake, "auth_ctx_rejected_total")).toEqual([
          { code: "unauthenticated", channel: "mcp" },
        ])
        expect(fake.spans.map((s) => s.name)).toContain("auth.get_ctx")
      }
      expectAllowlisted(fake)
      expectNoPersonalData(fake, [token])
    }
  )

  it("section 8.1: a user with no workspace logs auth.ctx.rejected no_membership with the user id and counts it", async () => {
    const { user, grant } = await connected()
    await callToolRaw(POST, grant.accessToken, "workspaces_get_context")
    expect(logsOf(fake, "auth.ctx.rejected")).toMatchObject([
      {
        level: "warn",
        actor: { type: "user", id: user.id },
        data: { code: "no_membership", channel: "mcp" },
      },
    ])
    expect(countersOf(fake, "auth_ctx_rejected_total")).toEqual([
      { code: "no_membership", channel: "mcp" },
    ])
    expect(countersOf(fake, "mcp_requests_total")).toEqual([
      { outcome: "no_membership" },
    ])
    expectAllowlisted(fake)
    expectNoPersonalData(fake, [user.email, grant.accessToken])
  })

  it("section 8.1: a viewer calling a workspace:manage tool logs auth.permission.denied with role and permission and counts it", async () => {
    const { user, workspaceId, memberId, grant } = await connected("viewer")
    await callToolRaw(POST, grant.accessToken, "fixture_manage")
    expect(logsOf(fake, "auth.permission.denied")).toMatchObject([
      {
        level: "warn",
        actor: { type: "user", id: user.id },
        data: {
          role: "viewer",
          permission: "workspace:manage",
          workspaceId,
          memberId,
          channel: "mcp",
        },
      },
    ])
    expect(countersOf(fake, "auth_permission_denied_total")).toEqual([
      { channel: "mcp" },
    ])
    expect(countersOf(fake, "mcp_requests_total")).toEqual([
      { outcome: "forbidden" },
    ])
    expectAllowlisted(fake)
  })

  it("section 8.1: an allowed call logs no permission denial and no ctx rejection", async () => {
    const { grant } = await connected("viewer")
    await callToolRaw(POST, grant.accessToken, "workspaces_get_context")
    expect(logsOf(fake, "auth.permission.denied")).toEqual([])
    expect(logsOf(fake, "auth.ctx.rejected")).toEqual([])
    expect(countersOf(fake, "auth_permission_denied_total")).toEqual([])
  })
})

describe("workspaces_get_context signals", () => {
  it("section 8.1: a call logs its outcome with the tool, user and client, ends an mcp.workspaces_get_context span and counts the call", async () => {
    const { user, grant } = await connected("admin")
    const client = await connectMcp(POST, grant.accessToken)
    fake.reset()
    await client.callTool({ name: "workspaces_get_context", arguments: {} })
    expect(logsOf(fake, "mcp.tool.called")).toMatchObject([
      {
        level: "info",
        actor: { type: "user", id: user.id },
        data: {
          tool: "workspaces_get_context",
          outcome: "ok",
          clientId: grant.clientId,
        },
      },
    ])
    expect(
      fake.spans.find((s) => s.name === "mcp.workspaces_get_context")
    ).toMatchObject({ status: "ok", attributes: { outcome: "ok" } })
    expect(countersOf(fake, "mcp_tool_calls_total")).toEqual([
      { tool: "workspaces_get_context", outcome: "ok" },
    ])
    expect(fake.durations.map((d) => d.name)).toContain("mcp_tool_duration_ms")
  })

  it("section 8.5: the workspace name, display name, email and token never reach a log, span or metric", async () => {
    const { user, grant } = await connected("owner")
    await callToolRaw(POST, grant.accessToken, "workspaces_get_context")
    await callToolRaw(POST, grant.accessToken, "fixture_manage")
    await callToolRaw(POST, "not-a-token", "workspaces_get_context")
    expect(fake.entries.length).toBeGreaterThan(0)
    expectAllowlisted(fake)
    expectNoPersonalData(fake, [
      WORKSPACE_NAME,
      DISPLAY_NAME,
      user.email,
      grant.accessToken,
      grant.refreshToken,
      "not-a-token",
    ])
  })
})
