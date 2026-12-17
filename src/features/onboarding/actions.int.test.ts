/**
 * Integration tests for `createWorkspaceAction` (ADR-0001, Phase 3, section
 * 4.3), against the local Supabase stack with real users, real Auth and RLS.
 *
 * Contract backend must follow:
 * - `createWorkspaceAction(formData: FormData): Promise<Result<CreatedWorkspace>>`
 *   in `src/features/onboarding/actions.ts` ("use server"). `CreatedWorkspace`
 *   is `{ workspaceId, created }` from the `workspaces` public door.
 * - It builds the request's client with `createSupabaseServerClient()` and
 *   calls `getSession` (a session is enough, no membership needed, AC-12);
 *   without a valid session it returns `err("unauthenticated", ...)`.
 * - It reads only the `name` entry of the form (a string) and passes it to
 *   `workspaces.createWorkspace(session, { name })`. Every other entry
 *   (`workspaceId`, `role`, `userId`, the `$ACTION_ID_*` fields Next adds)
 *   is ignored, never an error and never used. A missing or non-string `name`
 *   is `invalid_input` (the schema is strict, so it must receive only `name`).
 * - It does not redirect: the screen does. A repeated call returns the same
 *   workspace with `created: false`.
 * - Only `next/headers` is replaced here; Auth and the database are real.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { cookiesFor, type Cookie } from "@tests/helpers/cookie-client"
import { adminSql, closeAll } from "@tests/helpers/sql"
import {
  createTestUser,
  signInTestUser,
  type TestUser,
} from "@tests/helpers/users"

const jar = new Map<string, string>()

vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => {
      jar.set(name, value)
    },
  }),
}))

import { createWorkspaceAction } from "./actions"

afterAll(closeAll)

beforeEach(() => jar.clear())

function setCookies(cookies: Cookie[]) {
  jar.clear()
  for (const c of cookies) jar.set(c.name, c.value)
}

/** A user signed in through real Auth who has no membership. */
async function signedIn(): Promise<TestUser> {
  const user = await createTestUser()
  setCookies(await cookiesFor(await signInTestUser(user)))
  return user
}

function form(entries: Record<string, string | Blob>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(entries)) data.set(key, value)
  return data
}

type MembershipRow = {
  workspace_id: string
  role: string
  name: string
}

async function membershipsOf(userId: string): Promise<MembershipRow[]> {
  return adminSql<MembershipRow[]>`
    select m.workspace_id, m.role, w.name
    from public.workspace_members m
    join public.workspaces w on w.id = m.workspace_id
    where m.user_id = ${userId}`
}

async function countWorkspaces(): Promise<number> {
  const [row] = await adminSql<{ n: number }[]>`
    select count(*)::int as n from public.workspaces`
  return row.n
}

function unwrap<T>(r: { ok: boolean; data?: T }): T {
  expect(r.ok).toBe(true)
  return r.data as T
}

describe("createWorkspaceAction", () => {
  it("AC-1: works with a session and no membership: the user owns the new workspace", async () => {
    const user = await signedIn()
    expect(await membershipsOf(user.id)).toEqual([])

    const data = unwrap(await createWorkspaceAction(form({ name: "Home" })))

    expect(data.created).toBe(true)
    expect(data.workspaceId).toMatch(/^[0-9a-f-]{36}$/)
    expect(await membershipsOf(user.id)).toEqual([
      { workspace_id: data.workspaceId, role: "owner", name: "Home" },
    ])
  })

  it("AC-1: the workspace and its owner membership exist together (atomic), exactly one of each", async () => {
    const user = await signedIn()
    const data = unwrap(await createWorkspaceAction(form({ name: "Atomic" })))
    const [counts] = await adminSql<{ workspaces: number; members: number }[]>`
      select
        (select count(*)::int from public.workspaces where id = ${data.workspaceId}) as workspaces,
        (select count(*)::int from public.workspace_members
          where workspace_id = ${data.workspaceId}) as members`
    expect(counts).toEqual({ workspaces: 1, members: 1 })
    expect((await membershipsOf(user.id))[0].role).toBe("owner")
  })

  it.each([
    ["a name with surrounding spaces is trimmed", "  Family  ", "Family"],
    ["the longest allowed name (80)", "a".repeat(80), "a".repeat(80)],
  ])("AC-1: %s", async (_label, name, stored) => {
    const user = await signedIn()
    unwrap(await createWorkspaceAction(form({ name })))
    expect((await membershipsOf(user.id))[0].name).toBe(stored)
  })

  it.each([
    ["an empty name", form({ name: "" })],
    ["a blank name", form({ name: "   " })],
    ["a name over 80 characters", form({ name: "a".repeat(81) })],
    ["no name at all", form({})],
    ["a file instead of a string", form({ name: new Blob(["x"]) })],
  ])("AC-1: %s returns invalid_input and creates nothing", async (_l, data) => {
    const user = await signedIn()
    const before = await countWorkspaces()

    const result = await createWorkspaceAction(data)

    expect(result).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    })
    expect(await membershipsOf(user.id)).toEqual([])
    expect(await countWorkspaces()).toBe(before)
  })

  it("AC-1: without a session it returns unauthenticated and creates nothing", async () => {
    const before = await countWorkspaces()

    const result = await createWorkspaceAction(form({ name: "Ghost" }))

    expect(result).toMatchObject({
      ok: false,
      error: { code: "unauthenticated" },
    })
    expect(await countWorkspaces()).toBe(before)
  })

  it("AC-1: hostile fields (workspaceId, role, userId) are ignored: the caller owns a new workspace of their own", async () => {
    const victim = await createTestUser()
    const [target] = await adminSql<{ id: string }[]>`
      insert into public.workspaces (name) values ('Victim') returning id`
    await adminSql`
      insert into public.workspace_members (workspace_id, user_id, role)
      values (${target.id}, ${victim.id}, 'owner')`
    const user = await signedIn()

    const data = unwrap(
      await createWorkspaceAction(
        form({
          name: "Mine",
          workspaceId: target.id,
          role: "viewer",
          userId: victim.id,
        })
      )
    )

    expect(data.workspaceId).not.toBe(target.id)
    expect(await membershipsOf(user.id)).toEqual([
      { workspace_id: data.workspaceId, role: "owner", name: "Mine" },
    ])
    const members = await adminSql<{ user_id: string }[]>`
      select user_id from public.workspace_members where workspace_id = ${target.id}`
    expect(members).toEqual([{ user_id: victim.id }])
    expect(await membershipsOf(victim.id)).toHaveLength(1)
  })

  it("AC-3: a repeated call returns the same workspace and keeps one membership", async () => {
    const user = await signedIn()
    const first = unwrap(await createWorkspaceAction(form({ name: "First" })))
    const second = unwrap(await createWorkspaceAction(form({ name: "Second" })))

    expect(second).toEqual({ workspaceId: first.workspaceId, created: false })
    expect(await membershipsOf(user.id)).toEqual([
      { workspace_id: first.workspaceId, role: "owner", name: "First" },
    ])
  })

  it("AC-3: a user who already belongs to a workspace gets that one back and no second workspace", async () => {
    const user = await signedIn()
    const [existing] = await adminSql<{ id: string }[]>`
      insert into public.workspaces (name) values ('Existing') returning id`
    await adminSql`
      insert into public.workspace_members (workspace_id, user_id, role)
      values (${existing.id}, ${user.id}, 'viewer')`

    const data = unwrap(await createWorkspaceAction(form({ name: "Other" })))

    expect(data).toEqual({ workspaceId: existing.id, created: false })
    expect(await membershipsOf(user.id)).toHaveLength(1)
  })
})
