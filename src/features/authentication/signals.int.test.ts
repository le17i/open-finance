/**
 * Observability signals of the authentication actions (ADR-0001, section 8.1, rows
 * `signInWithGoogleAction`, `signOutAction` and "consent actions"), against the local Supabase
 * stack with real users and real Auth. Only `next/headers`, `next/navigation` and the
 * observability door (ADR-0002, replaced by its in-memory fake) are replaced.
 *
 * Contract observability must follow in `actions.ts` / `service.ts`:
 * - `signInWithGoogleAction`: `info` `authentication.signin.started`, `actor.type = "system"`,
 *   no data; a span `authentication.signin_start`; `auth_signin_started_total` + 1. Emitted
 *   before the redirect, which aborts the action with an exception.
 * - `signOutAction` after Auth accepted the sign-out: `info` `authentication.signout.completed`,
 *   `actor = { type: "user", id: userId }`; a span `authentication.signout`;
 *   `auth_signout_total` + 1. Without a session none of these is emitted (the rejection
 *   is `auth.ctx.rejected` from `getSession`, channel `web`).
 * - `decideConsentAction` that Auth accepted: `info` `oauth.consent.decided`, `actor = { type:
 *   "user", id: userId }`, `data = { decision: "approve" | "deny", clientId }` (the OAuth client
 *   id from the authorization details), a span `oauth.consent` (attribute `decision`) and
 *   `oauth_consent_total{decision}` + 1. A refused or invalid decision emits no
 *   `oauth.consent.decided`. The details response (email, client name, redirect URI) is
 *   never logged, even when it is fetched by `getConsentRequestAction`.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { cookiesFor, type Cookie } from "@tests/helpers/cookie-client"
import {
  OAUTH_REDIRECT_URI,
  registerOAuthClient,
  startAuthorization,
} from "@tests/helpers/oauth-client"
import {
  countersOf,
  expectAllowlisted,
  expectNoPersonalData,
  logsOf,
} from "@tests/helpers/signals"
import { closeAll } from "@tests/helpers/sql"
import { createTestUser, signInTestUser } from "@tests/helpers/users"

const fake = await vi.hoisted(async () => {
  const { createFakeObservability } = await import("@/server/observability")
  return createFakeObservability()
})
vi.mock("@/server/observability", () => fake.module)

const jar = new Map<string, string>()
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => {
      jar.set(name, value)
    },
  }),
}))

class RedirectSignal extends Error {
  constructor(readonly url: string) {
    super("NEXT_REDIRECT")
  }
}
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new RedirectSignal(url)
  },
}))

import {
  decideConsentAction,
  getConsentRequestAction,
  signInWithGoogleAction,
  signOutAction,
} from "./actions"

afterAll(closeAll)
beforeEach(() => {
  jar.clear()
  fake.reset()
})

const CLIENT_NAME = "Signals test client"

function useCookies(cookies: Cookie[]) {
  jar.clear()
  for (const c of cookies) jar.set(c.name, c.value)
}

async function run(action: () => Promise<unknown>) {
  try {
    return await action()
  } catch (e) {
    if (e instanceof RedirectSignal) return undefined
    throw e
  }
}

async function signedIn() {
  const user = await createTestUser({ displayName: "Ana Quality Tester" })
  return { user, cookies: await cookiesFor(await signInTestUser(user)) }
}

describe("sign-in start and sign-out", () => {
  it("section 8.1: signInWithGoogleAction logs authentication.signin.started, ends a span and counts it", async () => {
    await run(signInWithGoogleAction)
    expect(logsOf(fake, "authentication.signin.started")).toMatchObject([
      { level: "info", actor: { type: "system" } },
    ])
    expect(fake.spans.map((s) => s.name)).toContain(
      "authentication.signin_start"
    )
    expect(countersOf(fake, "auth_signin_started_total")).toEqual([{}])
    expectAllowlisted(fake)
    // The redirect URL carries the PKCE challenge and state.
    expectNoPersonalData(fake, ["code_challenge", "state=", "accounts.google"])
  })

  it("section 8.1: signOutAction logs authentication.signout.completed with the user id, ends a span and counts it", async () => {
    const { user, cookies } = await signedIn()
    useCookies(cookies)
    fake.reset()
    await run(signOutAction)
    expect(logsOf(fake, "authentication.signout.completed")).toMatchObject([
      { level: "info", actor: { type: "user", id: user.id } },
    ])
    expect(fake.spans.map((s) => s.name)).toContain("authentication.signout")
    expect(countersOf(fake, "auth_signout_total")).toEqual([{}])
    expectAllowlisted(fake)
    expectNoPersonalData(fake, [
      user.email,
      "Ana Quality Tester",
      ...cookies.map((c) => c.value),
    ])
  })

  it("section 8.1: signOutAction without a session logs auth.ctx.rejected on the web channel and no sign-out", async () => {
    await run(signOutAction)
    expect(logsOf(fake, "authentication.signout.completed")).toEqual([])
    expect(countersOf(fake, "auth_signout_total")).toEqual([])
    expect(countersOf(fake, "auth_ctx_rejected_total")).toEqual([
      { code: "unauthenticated", channel: "web" },
    ])
  })
})

describe("oauth consent", () => {
  async function pending() {
    const client = await registerOAuthClient(CLIENT_NAME)
    const started = await startAuthorization(client)
    return {
      clientId: client.clientId,
      authorizationId: started.authorizationId,
    }
  }

  it.each(["approve", "deny"] as const)(
    "section 8.1: %s logs oauth.consent.decided with the decision and client id, ends a span and counts it",
    async (decision) => {
      const { user, cookies } = await signedIn()
      const { clientId, authorizationId } = await pending()
      useCookies(cookies)
      const result = await decideConsentAction(authorizationId, decision)
      expect(result.ok).toBe(true)
      expect(logsOf(fake, "oauth.consent.decided")).toMatchObject([
        {
          level: "info",
          actor: { type: "user", id: user.id },
          data: { decision, clientId },
        },
      ])
      expect(fake.spans.find((s) => s.name === "oauth.consent")).toMatchObject({
        attributes: { decision },
      })
      expect(countersOf(fake, "oauth_consent_total")).toEqual([{ decision }])
      expectAllowlisted(fake)
      expectNoPersonalData(fake, [
        user.email,
        CLIENT_NAME,
        OAUTH_REDIRECT_URI,
        authorizationId,
      ])
    }
  )

  it("section 8.5: reading the consent details never puts the email, client name or redirect URI in a signal", async () => {
    const { user, cookies } = await signedIn()
    const { authorizationId } = await pending()
    useCookies(cookies)
    const result = await getConsentRequestAction(authorizationId)
    expect(result.ok).toBe(true)
    expect(logsOf(fake, "oauth.consent.decided")).toEqual([])
    expectAllowlisted(fake)
    expectNoPersonalData(fake, [
      user.email,
      CLIENT_NAME,
      OAUTH_REDIRECT_URI,
      authorizationId,
    ])
  })

  it.each([
    ["another user's request", "other"],
    ["an unknown request", "unknown"],
    ["no session", "anonymous"],
  ])(
    "section 8.1: a decision on %s emits no oauth.consent.decided and no consent count",
    async (_label, kind) => {
      const { cookies } = await signedIn()
      const { authorizationId } = await pending()
      if (kind === "other") {
        const owner = await signedIn()
        useCookies(owner.cookies)
        await getConsentRequestAction(authorizationId) // binds the request to the owner
      }
      if (kind !== "anonymous") useCookies(cookies)
      else jar.clear()
      const id =
        kind === "unknown"
          ? "00000000-0000-4000-8000-000000000000"
          : authorizationId
      if (kind === "other") useCookies(cookies)
      const result = await decideConsentAction(id, "approve")
      expect(result.ok).toBe(false)
      expect(logsOf(fake, "oauth.consent.decided")).toEqual([])
      expect(countersOf(fake, "oauth_consent_total")).toEqual([])
    }
  )
})
