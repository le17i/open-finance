/**
 * Observability signals of the workspaces service (ADR-0001, section 8.1, rows
 * `createWorkspace` and `getCtx`), against the local Supabase stack with real users and RLS.
 * Only the observability door (ADR-0002) is replaced by its in-memory fake.
 *
 * Contract observability must follow in `service.ts`:
 * - `createWorkspace` runs in a span `workspaces.create_workspace` (attribute `outcome`:
 *   `created`, `reused` or `failed`) and, for a valid name, always adds one
 *   `workspace_create_total{outcome}` and one duration `workspace_create_duration_ms{outcome}`.
 * - New workspace: `info` `workspaces.workspace.created`, `actor = { type: "user", id: userId }`,
 *   `data = { workspaceId, outcome: "created", currency }`, plus `workspaces_created_total{currency}` + 1.
 * - Existing one (`created === false`): `info` `workspaces.workspace.reused`, `data = {
 *   workspaceId, outcome: "reused" }`; `workspaces_created_total` is NOT incremented.
 * - Failure: `error` `workspaces.workspace.failed`, `data = { code: "workspace_creation_failed",
 *   outcome: "failed" }`, nothing from the thrown error; no `created` or `reused` line.
 * - Invalid input (`invalid_input`) is not an attempt: no log and no metric.
 * - `getCtx` without membership: `warn` `auth.ctx.rejected`, `actor = { type: "user", id:
 *   userId }`, `data = { code: "no_membership", channel }` with `channel = "mcp"` when the
 *   session has a `clientId` and `"web"` otherwise; `auth_ctx_rejected_total{code,channel}`
 *   + 1 and a span `auth.get_ctx`. With a membership `getCtx` logs nothing.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import {
  countersOf,
  expectAllowlisted,
  expectNoPersonalData,
  logsOf,
} from "@tests/helpers/signals"
import { adminSql, closeAll } from "@tests/helpers/sql"
import { createTestUser, type TestUser } from "@tests/helpers/users"
import { withUserDb, type UserTx } from "@/server/db/with-user-db"
import { createWorkspace, getCtx } from "./service"

const fake = await vi.hoisted(async () => {
  const { createFakeObservability } = await import("@/server/observability")
  return createFakeObservability()
})
vi.mock("@/server/observability", () => fake.module)

afterAll(closeAll)
beforeEach(() => fake.reset())

type Db = <T>(fn: (tx: UserTx) => Promise<T>) => Promise<T>
type Session = {
  userId: string
  displayName?: string
  clientId?: string
  db: Db
}

const NAME = "Ana's household"
const DISPLAY_NAME = "Ana Quality Tester"
const LEAKY = "jane.doe@example.com"

function sessionFor(
  user: TestUser,
  extra: { clientId?: string } = {}
): Session {
  return {
    userId: user.id,
    displayName: DISPLAY_NAME,
    ...extra,
    db: (fn) => withUserDb({ sub: user.id, role: "authenticated" }, fn),
  }
}

function failingSession(user: TestUser): Session {
  return {
    userId: user.id,
    db: (fn) =>
      withUserDb({ sub: user.id, role: "authenticated" }, async (tx) => {
        await fn(tx)
        throw new Error(`injected failure for ${LEAKY}`)
      }),
  }
}

describe("createWorkspace signals", () => {
  it("section 8.1: a new workspace logs workspaces.workspace.created, counts it and ends a span with the outcome", async () => {
    const user = await createTestUser({ displayName: DISPLAY_NAME })
    const result = await createWorkspace(sessionFor(user), { name: NAME })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(logsOf(fake, "workspaces.workspace.created")).toMatchObject([
      {
        level: "info",
        actor: { type: "user", id: user.id },
        data: {
          workspaceId: result.data.workspaceId,
          outcome: "created",
          currency: "BRL",
        },
      },
    ])
    expect(logsOf(fake, "workspaces.workspace.reused")).toEqual([])
    expect(countersOf(fake, "workspaces_created_total")).toEqual([
      { currency: "BRL" },
    ])
    expect(countersOf(fake, "workspace_create_total")).toEqual([
      { outcome: "created" },
    ])
    expect(fake.durations).toMatchObject([
      {
        name: "workspace_create_duration_ms",
        attributes: { outcome: "created" },
      },
    ])
    expect(
      fake.spans.find((s) => s.name === "workspaces.create_workspace")
    ).toMatchObject({ status: "ok", attributes: { outcome: "created" } })
    expectAllowlisted(fake)
    expectNoPersonalData(fake, [NAME, DISPLAY_NAME, user.email])
  })

  it("ADR-0003 section 8.1: a workspace created with USD logs and counts the currency code", async () => {
    const user = await createTestUser({ displayName: DISPLAY_NAME })
    const result = await createWorkspace(sessionFor(user), {
      name: NAME,
      currency: "USD",
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(logsOf(fake, "workspaces.workspace.created")).toMatchObject([
      {
        level: "info",
        data: {
          workspaceId: result.data.workspaceId,
          outcome: "created",
          currency: "USD",
        },
      },
    ])
    expect(countersOf(fake, "workspaces_created_total")).toEqual([
      { currency: "USD" },
    ])
    expectAllowlisted(fake)
    expectNoPersonalData(fake, [NAME, DISPLAY_NAME, user.email])
  })

  it("section 8.1: a repeated call logs workspaces.workspace.reused and does not count a creation", async () => {
    const user = await createTestUser()
    const first = await createWorkspace(sessionFor(user), { name: NAME })
    fake.reset()
    const second = await createWorkspace(sessionFor(user), { name: "Other" })
    expect(first.ok && second.ok).toBe(true)
    if (!first.ok) return
    expect(logsOf(fake, "workspaces.workspace.reused")).toMatchObject([
      {
        level: "info",
        actor: { type: "user", id: user.id },
        data: { workspaceId: first.data.workspaceId, outcome: "reused" },
      },
    ])
    expect(logsOf(fake, "workspaces.workspace.created")).toEqual([])
    expect(countersOf(fake, "workspaces_created_total")).toEqual([])
    expect(countersOf(fake, "workspace_create_total")).toEqual([
      { outcome: "reused" },
    ])
    expectNoPersonalData(fake, [NAME, "Other"])
  })

  it("section 8.1: a failed creation logs an error with the code and no thrown text, counts it and leaves no created line", async () => {
    const user = await createTestUser()
    const result = await createWorkspace(failingSession(user), { name: NAME })
    expect(result).toMatchObject({
      ok: false,
      error: { code: "workspace_creation_failed" },
    })
    expect(logsOf(fake, "workspaces.workspace.failed")).toMatchObject([
      {
        level: "error",
        actor: { type: "user", id: user.id },
        data: { code: "workspace_creation_failed", outcome: "failed" },
      },
    ])
    expect(logsOf(fake, "workspaces.workspace.created")).toEqual([])
    expect(countersOf(fake, "workspaces_created_total")).toEqual([])
    expect(countersOf(fake, "workspace_create_total")).toEqual([
      { outcome: "failed" },
    ])
    expect(
      fake.spans.find((s) => s.name === "workspaces.create_workspace")
    ).toMatchObject({ attributes: { outcome: "failed" } })
    expectAllowlisted(fake)
    expectNoPersonalData(fake, [NAME, LEAKY, "injected failure"])
  })

  it.each([
    [{ name: "" }],
    [{ name: "   " }],
    [{ name: "x".repeat(81) }],
    [{ name: NAME, currency: "XYZ" }],
  ])(
    "section 8.1: invalid input %j is not an attempt and emits nothing",
    async (input) => {
      const user = await createTestUser()
      await createWorkspace(sessionFor(user), input)
      expect(fake.entries).toEqual([])
      expect(fake.counters).toEqual([])
    }
  )
})

describe("getCtx signals", () => {
  it.each([
    ["a web session", undefined, "web"],
    ["an OAuth client session", "client-1", "mcp"],
  ])(
    "section 8.1: %s without a membership logs auth.ctx.rejected no_membership",
    async (_label, clientId, channel) => {
      const user = await createTestUser({ displayName: DISPLAY_NAME })
      const result = await getCtx(sessionFor(user, { clientId }))
      expect(result).toMatchObject({
        ok: false,
        error: { code: "no_membership" },
      })
      expect(logsOf(fake, "auth.ctx.rejected")).toMatchObject([
        {
          level: "warn",
          actor: { type: "user", id: user.id },
          data: { code: "no_membership", channel },
        },
      ])
      expect(countersOf(fake, "auth_ctx_rejected_total")).toEqual([
        { code: "no_membership", channel },
      ])
      expect(fake.spans.find((s) => s.name === "auth.get_ctx")).toBeDefined()
      expectAllowlisted(fake)
      expectNoPersonalData(fake, [user.email, DISPLAY_NAME])
    }
  )

  it("section 8.1: a user with a membership logs no rejection", async () => {
    const user = await createTestUser()
    const [w] = await adminSql<{ id: string }[]>`
      insert into public.workspaces (name) values (${NAME}) returning id`
    await adminSql`
      insert into public.workspace_members (workspace_id, user_id, role)
      values (${w.id}, ${user.id}, 'owner')`
    const result = await getCtx(sessionFor(user))
    expect(result.ok).toBe(true)
    expect(logsOf(fake, "auth.ctx.rejected")).toEqual([])
    expect(countersOf(fake, "auth_ctx_rejected_total")).toEqual([])
  })
})
