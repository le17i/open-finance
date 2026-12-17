/**
 * Integration tests for the OAuth consent actions (ADR-0001, Phase 4), against
 * the local Supabase stack. The consent screen is simulated by the actions; the
 * LLM client is the test OAuth client from `tests/helpers/oauth-client.ts`.
 *
 * Contract backend must follow:
 * - Both actions need a cookie session through `getSession({ supabase })`
 *   (no membership). Without one they return `err("unauthenticated", ...)` and
 *   never call the OAuth server. Input is parsed with `authorizationIdSchema`
 *   (a uuid) and `consentDecisionSchema` (`"approve" | "deny"`), both exported
 *   from `./schemas`; bad input returns `err("invalid_input", ...)` before
 *   any call to Auth.
 * - `getConsentRequestAction(authorizationId): Promise<Result<ConsentRequest>>`
 *   calls `supabase.auth.oauth.getAuthorizationDetails(id)`. The first signed-in
 *   caller binds the request to themselves. `data` is exactly
 *   `{ clientName: string, redirectUri: string, scopes: string[] }` (scopes
 *   split from the space-separated string): the email, user id and client id
 *   in the Auth response are never returned.
 * - `decideConsentAction(authorizationId, decision): Promise<Result<{ redirectUrl: string }>>`
 *   calls `approveAuthorization` or `denyAuthorization` with
 *   `{ skipBrowserRedirect: true }` and returns the URL the client must be sent
 *   to (`code` and `state` on approve, `error=access_denied` and `state` on
 *   deny). It does not call `redirect()`: the screen navigates.
 * - Auth errors map to: 404 `oauth_authorization_not_found` (a request bound
 *   to another user, or an unknown id) -> `not_found`; `validation_failed`
 *   (already decided or expired) -> `no_longer_pending`; anything else ->
 *   `auth_unavailable`. Messages never contain the user's email.
 * - Nothing is written to the console with the details response.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import {
  OAUTH_REDIRECT_URI,
  registerOAuthClient,
  startAuthorization,
} from "@tests/helpers/oauth-client"
import { type Cookie, cookiesFor } from "@tests/helpers/cookie-client"
import { closeAll } from "@tests/helpers/sql"
import { createTestUser, signInTestUser } from "@tests/helpers/users"
import type { z } from "zod"
import type { consentDecisionSchema } from "./schemas"

type Decision = z.infer<typeof consentDecisionSchema>

const jar = new Map<string, string>()

vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => {
      jar.set(name, value)
    },
  }),
}))
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("the consent actions must not redirect")
  },
}))

import { decideConsentAction, getConsentRequestAction } from "./actions"

afterAll(closeAll)

beforeEach(() => {
  jar.clear()
})

const CLIENT_NAME = "Consent test client"
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000"

function useCookies(cookies: Cookie[]) {
  jar.clear()
  for (const c of cookies) jar.set(c.name, c.value)
}

async function newUser() {
  const user = await createTestUser()
  const cookies = await cookiesFor(await signInTestUser(user))
  return { user, cookies }
}

async function newRequest() {
  const client = await registerOAuthClient(CLIENT_NAME)
  return startAuthorization(client)
}

describe("getConsentRequestAction", () => {
  it("T-17: returns the client name, redirect URI and scopes of the signed-in user's request", async () => {
    const { cookies } = await newUser()
    const { authorizationId } = await newRequest()
    useCookies(cookies)
    const result = await getConsentRequestAction(authorizationId)
    expect(result).toEqual({
      ok: true,
      data: {
        clientName: CLIENT_NAME,
        redirectUri: OAUTH_REDIRECT_URI,
        scopes: ["openid", "email"],
      },
    })
  })

  it("T-17: never returns the user's email, user id or any extra field", async () => {
    const { user, cookies } = await newUser()
    const { authorizationId } = await newRequest()
    useCookies(cookies)
    const result = await getConsentRequestAction(authorizationId)
    const serialized = JSON.stringify(result)
    expect(serialized).not.toContain(user.email)
    expect(serialized).not.toContain(user.id)
    expect(result.ok && Object.keys(result.data).sort()).toEqual([
      "clientName",
      "redirectUri",
      "scopes",
    ])
  })

  it("T-17: does not log the details response (no email in the console)", async () => {
    const { user, cookies } = await newUser()
    const { authorizationId } = await newRequest()
    useCookies(cookies)
    const spies = (["log", "info", "warn", "error", "debug"] as const).map(
      (level) => vi.spyOn(console, level).mockImplementation(() => {})
    )
    try {
      await getConsentRequestAction(authorizationId)
      const logged = JSON.stringify(spies.flatMap((s) => s.mock.calls))
      expect(logged).not.toContain(user.email)
    } finally {
      for (const spy of spies) spy.mockRestore()
    }
  })

  it("T-17: without a session it returns unauthenticated", async () => {
    const { authorizationId } = await newRequest()
    const result = await getConsentRequestAction(authorizationId)
    expect(result).toMatchObject({
      ok: false,
      error: { code: "unauthenticated" },
    })
  })

  it("T-19: the first signed-in caller binds the request; user B then gets not_found and no details", async () => {
    const a = await newUser()
    const b = await newUser()
    const { authorizationId } = await newRequest()
    useCookies(a.cookies)
    expect((await getConsentRequestAction(authorizationId)).ok).toBe(true)
    useCookies(b.cookies)
    const result = await getConsentRequestAction(authorizationId)
    expect(result).toMatchObject({ ok: false, error: { code: "not_found" } })
    expect(JSON.stringify(result)).not.toContain(CLIENT_NAME)
  })

  it("T-19: an unknown authorization id returns not_found", async () => {
    const { cookies } = await newUser()
    useCookies(cookies)
    expect(await getConsentRequestAction(UNKNOWN_ID)).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    })
  })

  it.each([
    ["an empty id", ""],
    ["a non-uuid id", "not-a-uuid"],
    ["an id with a path", `${UNKNOWN_ID}/../x`],
  ])("T-19: %s returns invalid_input", async (_label, id) => {
    const { cookies } = await newUser()
    useCookies(cookies)
    expect(await getConsentRequestAction(id)).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    })
  })
})

describe("decideConsentAction", () => {
  const decisions: {
    decision: Decision
    param: "code" | "error"
    value?: string
  }[] = [
    { decision: "approve", param: "code" },
    { decision: "deny", param: "error", value: "access_denied" },
  ]

  it.each(decisions)(
    "T-19: $decision returns the client's redirect URL with $param",
    async ({ decision, param, value }) => {
      const { cookies } = await newUser()
      const { authorizationId } = await newRequest()
      useCookies(cookies)
      await getConsentRequestAction(authorizationId)
      const result = await decideConsentAction(authorizationId, decision)
      expect(result.ok).toBe(true)
      const url = new URL(result.ok ? result.data.redirectUrl : "")
      expect(`${url.origin}${url.pathname}`).toBe(OAUTH_REDIRECT_URI)
      expect(url.searchParams.get("state")).toBeTruthy()
      if (value) expect(url.searchParams.get(param)).toBe(value)
      else expect(url.searchParams.get(param)).toBeTruthy()
      expect(url.searchParams.has("code")).toBe(decision === "approve")
    }
  )

  it("T-19: the data is only { redirectUrl }", async () => {
    const { cookies } = await newUser()
    const { authorizationId } = await newRequest()
    useCookies(cookies)
    const result = await decideConsentAction(authorizationId, "deny")
    expect(result.ok && Object.keys(result.data)).toEqual(["redirectUrl"])
  })

  it.each(decisions.map((d) => d.decision))(
    "T-19: without a session %s returns unauthenticated and the request stays pending",
    async (decision) => {
      const { cookies } = await newUser()
      const { authorizationId } = await newRequest()
      const result = await decideConsentAction(authorizationId, decision)
      expect(result).toMatchObject({
        ok: false,
        error: { code: "unauthenticated" },
      })
      useCookies(cookies)
      expect((await getConsentRequestAction(authorizationId)).ok).toBe(true)
    }
  )

  it.each(decisions.map((d) => d.decision))(
    "T-19: user B cannot %s user A's request, and A can still decide it",
    async (decision) => {
      const a = await newUser()
      const b = await newUser()
      const { authorizationId } = await newRequest()
      useCookies(a.cookies)
      await getConsentRequestAction(authorizationId)
      useCookies(b.cookies)
      expect(
        await decideConsentAction(authorizationId, decision)
      ).toMatchObject({ ok: false, error: { code: "not_found" } })
      useCookies(a.cookies)
      expect((await decideConsentAction(authorizationId, "deny")).ok).toBe(true)
    }
  )

  it.each(decisions.map((d) => d.decision))(
    "T-19: deciding an already decided request (%s) returns no_longer_pending",
    async (decision) => {
      const { cookies } = await newUser()
      const { authorizationId } = await newRequest()
      useCookies(cookies)
      await getConsentRequestAction(authorizationId)
      expect((await decideConsentAction(authorizationId, decision)).ok).toBe(
        true
      )
      expect(
        await decideConsentAction(authorizationId, decision)
      ).toMatchObject({ ok: false, error: { code: "no_longer_pending" } })
    }
  )

  it.each([
    ["an empty id", "", "approve"],
    ["a non-uuid id", "not-a-uuid", "deny"],
    ["an unknown decision", UNKNOWN_ID, "allow"],
    ["a different-case decision", UNKNOWN_ID, "Approve"],
    ["an empty decision", UNKNOWN_ID, ""],
  ])("T-19: %s returns invalid_input", async (_label, id, decision) => {
    const { cookies } = await newUser()
    useCookies(cookies)
    const result = await decideConsentAction(id, decision as Decision)
    expect(result).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    })
  })

  it("T-19: an unknown authorization id returns not_found", async () => {
    const { cookies } = await newUser()
    useCookies(cookies)
    expect(await decideConsentAction(UNKNOWN_ID, "approve")).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    })
  })

  it("T-19: an invalid-input call does not decide the request", async () => {
    const { cookies } = await newUser()
    const { authorizationId } = await newRequest()
    useCookies(cookies)
    await decideConsentAction(authorizationId, "allow" as Decision)
    expect((await decideConsentAction(authorizationId, "deny")).ok).toBe(true)
  })
})
