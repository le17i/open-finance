/**
 * Observability of `getSession` for the web channel (ADR-0001, section 8.1, row `getSession` /
 * `getCtx`). Needs no database: a cookie session that Auth does not know is rejected before
 * any query. The MCP channel is covered in `src/app/api/mcp/signals.int.test.ts`.
 *
 * Contract observability must follow: a rejected `getSession` logs `warn` `auth.ctx.rejected`
 * with `actor.type = "system"` and `data = { code: "unauthenticated", channel }`, runs in a span
 * `auth.get_ctx` and adds one `auth_ctx_rejected_total{code,channel}`; `channel` is `web` for
 * `{ supabase }` and `mcp` for `{ bearerToken }`. A successful `getSession` emits no log line.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  countersOf,
  expectAllowlisted,
  expectNoPersonalData,
  logsOf,
} from "@tests/helpers/signals"
import { getSession, type CookieSource } from "./session"

const fake = await vi.hoisted(async () => {
  const { createFakeObservability } = await import("@/server/observability")
  return createFakeObservability()
})
vi.mock("@/server/observability", () => fake.module)

beforeEach(() => fake.reset())

const LEAKY = "jane.doe@example.com"

function cookieSource(
  getUser: () => Promise<{ data: { user: null }; error: Error | null }>
): CookieSource {
  return { supabase: { auth: { getUser } } } as unknown as CookieSource
}

describe("getSession signals", () => {
  it.each([
    [
      "an unknown cookie session",
      cookieSource(async () => ({
        data: { user: null },
        error: new Error(LEAKY),
      })),
      "web",
    ],
    [
      "a Supabase client that throws",
      cookieSource(async () => {
        throw new Error(`network down for ${LEAKY}`)
      }),
      "web",
    ],
    ["an empty bearer token", { bearerToken: "" }, "mcp"],
  ] as const)(
    "section 8.1: %s logs auth.ctx.rejected unauthenticated and counts it",
    async (_label, source, channel) => {
      const result = await getSession(source)
      expect(result).toMatchObject({
        ok: false,
        error: { code: "unauthenticated" },
      })
      expect(logsOf(fake, "auth.ctx.rejected")).toMatchObject([
        {
          level: "warn",
          actor: { type: "system" },
          data: { code: "unauthenticated", channel },
        },
      ])
      expect(countersOf(fake, "auth_ctx_rejected_total")).toEqual([
        { code: "unauthenticated", channel },
      ])
      expect(fake.spans.find((s) => s.name === "auth.get_ctx")).toBeDefined()
      expectAllowlisted(fake)
      expectNoPersonalData(fake, [LEAKY])
    }
  )
})
