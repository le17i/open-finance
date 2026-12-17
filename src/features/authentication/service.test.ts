/**
 * Unit tests for `completeSignIn` (ADR-0001, Phase 3, section 4.3).
 *
 * Contract backend must follow (shape the `/auth/callback` route composes):
 * - `completeSignIn(deps: SignInDeps, query: unknown): Promise<Result<SignInOutcome>>`
 *   where `deps = { supabase }` is the request's client (only
 *   `auth.exchangeCodeForSession` is used) and `query` is the raw, untrusted
 *   query of the callback (the function validates it with `callbackQuerySchema`;
 *   a `next` that fails validation falls back to `/`, it never fails the sign-in).
 * - `ok({ next })`: the code was exchanged; `next` is the validated return
 *   path or `/`. The route then calls `getSession` and `onboarding.getNextStep`.
 * - `err("auth_cancelled")`: `error` is present (user cancelled, AC-7). The
 *   exchange is never called, even if a `code` is also present.
 * - `err("auth_unavailable")`: the exchange returned an error or threw (AC-8),
 *   or the query has no `code` and no `error`. It never throws, and the
 *   error message never echoes the code.
 * - The route maps the codes to `/?auth_error=access_denied` and
 *   `/?auth_error=auth_unavailable`. Only the edge (Google, behind
 *   `exchangeCodeForSession`) is faked here; the real Auth failure is
 *   covered by the route int test.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"
import { completeSignIn, type SignInDeps } from "./service"

type Exchange = SignInDeps["supabase"]["auth"]["exchangeCodeForSession"]
type Exchanged = Awaited<ReturnType<Exchange>>

const exchange = vi.fn<Exchange>()
const deps: SignInDeps = {
  supabase: { auth: { exchangeCodeForSession: exchange } },
}

/** The edge fake: the SDK's response types are not constructible by hand, so the cast lives here only. */
const response = (error: { message: string; status: number } | null) =>
  ({
    data: error ? { session: null, user: null } : { session: {}, user: {} },
    error: error && { name: "AuthApiError", ...error },
  }) as unknown as Exchanged

const exchanged = response(null)
const failed = (status: number) =>
  response({ message: "provider failed", status })

beforeEach(() => {
  exchange.mockReset()
  exchange.mockResolvedValue(exchanged)
})

describe("completeSignIn", () => {
  it.each([
    ["only an error", { error: "access_denied" }],
    ["an error and a code", { error: "access_denied", code: "abc" }],
    ["an error and a next path", { error: "access_denied", next: "/a" }],
  ])(
    "AC-7: %s returns auth_cancelled and never exchanges",
    async (_n, query) => {
      const result = await completeSignIn(deps, query)
      expect(result).toMatchObject({
        ok: false,
        error: { code: "auth_cancelled" },
      })
      expect(exchange).not.toHaveBeenCalled()
    }
  )

  it.each([
    ["an Auth error", () => exchange.mockResolvedValue(failed(500))],
    ["an Auth 4xx error", () => exchange.mockResolvedValue(failed(400))],
    [
      "a thrown network error",
      () => exchange.mockRejectedValue(new Error("fetch failed")),
    ],
  ])("AC-8: %s returns auth_unavailable", async (_n, arrange) => {
    arrange()
    const result = await completeSignIn(deps, { code: "secret-code" })
    expect(result).toMatchObject({
      ok: false,
      error: { code: "auth_unavailable" },
    })
    if (!result.ok) expect(result.error.message).not.toContain("secret-code")
    expect(exchange).toHaveBeenCalledWith("secret-code")
  })

  it.each([
    ["an empty query", {}],
    ["a next path and no code", { next: "/a" }],
  ])(
    "AC-8: %s has nothing to exchange and returns auth_unavailable",
    async (_n, query) => {
      const result = await completeSignIn(deps, query)
      expect(result).toMatchObject({
        ok: false,
        error: { code: "auth_unavailable" },
      })
      expect(exchange).not.toHaveBeenCalled()
    }
  )

  it.each([
    ["no next", { code: "abc" }, "/"],
    ["a valid next", { code: "abc", next: "/a/b?x=1" }, "/a/b?x=1"],
    ["a protocol-relative next", { code: "abc", next: "//evil.example" }, "/"],
    ["an absolute next", { code: "abc", next: "https://evil.example" }, "/"],
    ["an encoded next", { code: "abc", next: "/%2f%2fevil.example" }, "/"],
  ])(
    "T-6: success with %s returns the validated next or /",
    async (_n, query, next) => {
      const result = await completeSignIn(deps, query)
      expect(result).toEqual({ ok: true, data: { next } })
      expect(exchange).toHaveBeenCalledExactlyOnceWith("abc")
    }
  )

  it.each([
    ["a non-object query", "code=abc"],
    ["null", null],
    ["a non-string code", { code: 1 }],
    ["an array code", { code: ["a", "b"] }],
  ])(
    "AC-8: %s returns auth_unavailable and never throws",
    async (_n, query) => {
      const result = await completeSignIn(deps, query)
      expect(result).toMatchObject({
        ok: false,
        error: { code: "auth_unavailable" },
      })
      expect(exchange).not.toHaveBeenCalled()
    }
  )
})
