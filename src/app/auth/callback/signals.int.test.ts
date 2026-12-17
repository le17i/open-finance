/**
 * Observability signals of `GET /auth/callback` (ADR-0001, section 8.1), against the local
 * Supabase stack with real users, real Auth and RLS. As in `route.int.test.ts` only Google's
 * code exchange is faked; the observability door (ADR-0002) is replaced by its in-memory fake.
 *
 * Contract observability must follow in `route.ts`, once per request:
 * - `info` `authentication.signin.completed` with `data.outcome` and `data.hasWorkspace`
 *   (boolean). `signed_in`: `actor = { type: "user", id: userId }`, `hasWorkspace` is whether
 *   the user has a membership (the redirect is not `/onboarding`). `cancelled` (provider
 *   returned `error`) and `provider_error` (exchange failed or threw, or no usable query):
 *   `actor.type = "system"`, `hasWorkspace = false`.
 * - A span `authentication.signin_callback` with attributes `outcome` and `hasWorkspace`.
 * - `auth_signin_total{outcome,has_workspace}` + 1 and one `auth_signin_duration_ms{outcome}`.
 * - The callback creates nothing, so no `workspaces.*` line is emitted. The raw callback URL,
 *   the authorization code, `next` and the session cookies are never captured.
 */
import { randomUUID } from "node:crypto"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import {
  countersOf,
  expectAllowlisted,
  expectNoPersonalData,
  logsOf,
} from "@tests/helpers/signals"
import { adminSql, closeAll } from "@tests/helpers/sql"
import {
  createTestUser,
  signInTestUser,
  type TestSession,
  type TestUser,
} from "@tests/helpers/users"
import type * as SupabaseServer from "@/lib/supabase/server"

const fake = await vi.hoisted(async () => {
  const { createFakeObservability } = await import("@/server/observability")
  return createFakeObservability()
})
vi.mock("@/server/observability", () => fake.module)

const SITE = "http://localhost:3000"
const jar = new Map<string, string>()

vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => {
      jar.set(name, value)
    },
  }),
}))

type Provider = { kind: "session"; session: TestSession } | { kind: "throws" }
const provider = new Map<string, Provider>()

vi.mock("@/lib/supabase/server", async (importOriginal) => {
  const original = await importOriginal<typeof SupabaseServer>()
  return {
    ...original,
    createSupabaseServerClient: async () => {
      const client = await original.createSupabaseServerClient()
      const real = client.auth.exchangeCodeForSession.bind(client.auth)
      client.auth.exchangeCodeForSession = (async (code: string) => {
        const outcome = provider.get(code)
        if (outcome?.kind === "throws") throw new TypeError("fetch failed")
        if (outcome?.kind !== "session") return real(code)
        const { data, error } = await client.auth.setSession({
          access_token: outcome.session.accessToken,
          refresh_token: outcome.session.refreshToken,
        })
        await new Promise((r) => setTimeout(r, 50))
        if (error || !data.session) throw new Error("test session was rejected")
        return {
          data: { user: data.session.user, session: data.session },
          error: null,
        }
      }) as typeof client.auth.exchangeCodeForSession
      return client
    },
  }
})

import { GET } from "./route"

afterAll(closeAll)
beforeEach(() => {
  jar.clear()
  provider.clear()
  fake.reset()
})

const DISPLAY_NAME = "Ana Quality Tester"
const WORKSPACE_NAME = "Ana's household"

async function userReturningFromGoogle(
  options: { withWorkspace?: boolean } = {}
) {
  const user: TestUser = await createTestUser({ displayName: DISPLAY_NAME })
  if (options.withWorkspace) {
    const [w] = await adminSql<{ id: string }[]>`
      insert into public.workspaces (name) values (${WORKSPACE_NAME}) returning id`
    await adminSql`
      insert into public.workspace_members (workspace_id, user_id, role)
      values (${w.id}, ${user.id}, 'owner')`
  }
  const session = await signInTestUser(user)
  const code = `code-${randomUUID()}`
  provider.set(code, { kind: "session", session })
  return { user, code }
}

function callback(query: Record<string, string>): Promise<Response> {
  const url = new URL("/auth/callback", SITE)
  for (const [key, value] of Object.entries(query))
    url.searchParams.set(key, value)
  return GET(new Request(url))
}

function expectOneOutcome(
  outcome: string,
  hasWorkspace: boolean,
  actor: Record<string, unknown>
) {
  expect(logsOf(fake, "authentication.signin.completed")).toMatchObject([
    { level: "info", actor, data: { outcome, hasWorkspace } },
  ])
  expect(countersOf(fake, "auth_signin_total")).toEqual([
    { outcome, has_workspace: hasWorkspace },
  ])
  expect(
    fake.spans.find((s) => s.name === "authentication.signin_callback")
  ).toMatchObject({ attributes: { outcome, hasWorkspace } })
  expect(fake.durations).toMatchObject([
    { name: "auth_signin_duration_ms", attributes: { outcome } },
  ])
}

describe("GET /auth/callback signals", () => {
  it.each([
    ["with a workspace", true],
    ["without a workspace", false],
  ])(
    "section 8.1: a sign-in %s logs signed_in with hasWorkspace, counts it and times it",
    async (_label, withWorkspace) => {
      const { user, code } = await userReturningFromGoogle({ withWorkspace })
      await callback({ code })
      expectOneOutcome("signed_in", withWorkspace, {
        type: "user",
        id: user.id,
      })
      expectAllowlisted(fake)
      expectNoPersonalData(fake, [
        user.email,
        DISPLAY_NAME,
        WORKSPACE_NAME,
        code,
      ])
    }
  )

  it.each([
    [
      "cancelled",
      { error: "access_denied", error_description: "jane@example.com said no" },
    ],
    ["provider_error", { code: "code-never-issued" }],
  ])(
    "section 8.1: a %s callback logs that outcome as a system actor, with hasWorkspace false",
    async (outcome, query) => {
      await callback(query)
      expectOneOutcome(outcome, false, { type: "system" })
      expectAllowlisted(fake)
      expectNoPersonalData(fake, [
        "jane@example.com",
        "access_denied",
        "code-never-issued",
      ])
    }
  )

  it("section 8.1: an exchange that throws is a provider_error", async () => {
    provider.set("code-boom", { kind: "throws" })
    await callback({ code: "code-boom" })
    expectOneOutcome("provider_error", false, { type: "system" })
    expectNoPersonalData(fake, ["code-boom", "fetch failed"])
  })

  it("section 8.1: the callback emits exactly one sign-in signal and no workspace signal", async () => {
    const { code } = await userReturningFromGoogle()
    await callback({ code })
    expect(
      fake.entries.filter((e) => e.action.startsWith("workspaces."))
    ).toEqual([])
    expect(logsOf(fake, "authentication.signin.completed")).toHaveLength(1)
  })

  it("section 8.5: the raw callback URL, next and the session cookies never reach a signal", async () => {
    const { user, code } = await userReturningFromGoogle({
      withWorkspace: true,
    })
    const next = "/reports/2026?tab=private-tab"
    await callback({ code, next })
    expectNoPersonalData(fake, [
      next,
      "private-tab",
      "/auth/callback",
      code,
      user.email,
      ...[...jar.values()],
    ])
  })
})
