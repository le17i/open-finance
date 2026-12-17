/**
 * Observability signals of the generic MCP server (ADR-0001, section 8.1, rows "MCP
 * endpoint and discovery" and "MCP workspaces_get_context"), through the layer from
 * ADR-0002 (`@/server/observability`, replaced by its in-memory fake).
 *
 * Contract observability must follow in `createMcpHandler` (`server.ts`):
 * - One span `mcp.request` per HTTP request (attributes `outcome`, set before it ends) and
 *   one counter `mcp_requests_total{outcome}`. `outcome` is `ok`, `unauthenticated`, or the
 *   error code of the `tools/call` it carried (`no_membership`, `forbidden`,
 *   `invalid_input`, `unknown_tool`, `internal_error`, or the handler's own code).
 * - A rejected request (401) logs `warn` `mcp.request.rejected` with `data.code`.
 * - A `tools/call` of a known tool runs inside a span `mcp.<tool name>` and logs
 *   `mcp.tool.called` with `data.tool`, `data.outcome` (`ok` or `error`), `data.durationMs`
 *   and, on error, `data.code`; `info` on ok, `warn` on error. It adds one counter
 *   `mcp_tool_calls_total{tool,outcome}` and one duration `mcp_tool_duration_ms{tool}`.
 * - A handler that throws logs `error` `mcp.tool.failed` with `data.tool` and
 *   `data.code = "internal_error"` and nothing from the thrown error.
 * - Log lines use `actor.type = "mcp"`; the server is generic and has no user id.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"
import { callToolRaw, postJsonRpc } from "@tests/helpers/mcp-client"
import {
  countersOf,
  expectAllowlisted,
  expectNoPersonalData,
  logsOf,
} from "@tests/helpers/signals"
import { err, ok, type Result } from "@/lib/result"
import { createMcpHandler } from "./server"
import type { McpTool } from "./types"

const fake = await vi.hoisted(async () => {
  const { createFakeObservability } = await import("@/server/observability")
  return createFakeObservability()
})
vi.mock("@/server/observability", () => fake.module)

type FakeCtx = { role: string }

const HOSTILE = "jane.doe@example.com"

function setup(
  overrides: {
    authenticate?: () => Promise<Result<FakeCtx>>
    authorize?: (ctx: FakeCtx, permission: string) => Result<null>
    handler?: McpTool<FakeCtx>["handler"]
  } = {}
) {
  const tool: McpTool<FakeCtx> = {
    name: "fixture_tool",
    title: "Fixture",
    description: "A fixture.",
    inputSchema: z.object({}),
    permission: "workspace:read",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    handler: overrides.handler ?? (async () => ok({ done: true })),
  }
  return createMcpHandler<FakeCtx, string>({
    tools: [tool],
    authenticate: overrides.authenticate ?? (async () => ok({ role: "owner" })),
    authorize: overrides.authorize ?? (() => ok(null)),
    resourceMetadataUrl: "https://app.example/api/mcp/oauth-protected-resource",
    serverInfo: { name: "test", version: "1.0.0" },
  })
}

beforeEach(() => fake.reset())

describe("mcp.request", () => {
  it("section 8.1: a request without a valid token logs a warn with the code, counts it and ends a mcp.request span", async () => {
    const endpoint = setup({
      authenticate: async () => err("unauthenticated", "Sign in to continue."),
    })
    const response = await callToolRaw(endpoint, "bad-token", "fixture_tool")
    expect(response.status).toBe(401)
    expect(logsOf(fake, "mcp.request.rejected")).toMatchObject([
      { level: "warn", data: { code: "unauthenticated" } },
    ])
    expect(countersOf(fake, "mcp_requests_total")).toEqual([
      { outcome: "unauthenticated" },
    ])
    expect(fake.spans).toMatchObject([
      { name: "mcp.request", attributes: { outcome: "unauthenticated" } },
    ])
    expect(logsOf(fake, "mcp.tool.called")).toEqual([])
  })

  it("section 8.1: a request whose authenticate throws is an internal_error: 500, error log, counter and span, no PII", async () => {
    const endpoint = setup({
      authenticate: async () => {
        throw new Error(`boom ${HOSTILE}`)
      },
    })
    const response = await callToolRaw(endpoint, "t", "fixture_tool")
    expect(response.status).toBe(500)
    expect(logsOf(fake, "mcp.request.rejected")).toEqual([])
    expect(logsOf(fake, "mcp.request.failed")).toMatchObject([
      { level: "error", data: { code: "internal_error" } },
    ])
    expect(countersOf(fake, "mcp_requests_total")).toEqual([
      { outcome: "internal_error" },
    ])
    expect(fake.spans).toMatchObject([
      { name: "mcp.request", attributes: { outcome: "internal_error" } },
    ])
    expectNoPersonalData(fake, [HOSTILE])
  })

  it("section 8.1: a request that is not a tool call and is authenticated counts as ok", async () => {
    const endpoint = setup()
    await postJsonRpc(endpoint, "t", { method: "tools/list" })
    expect(countersOf(fake, "mcp_requests_total")).toEqual([{ outcome: "ok" }])
    expect(logsOf(fake, "mcp.request.rejected")).toEqual([])
  })

  it.each([
    [
      "no_membership",
      { authenticate: async () => err("no_membership", "Finish setup.") },
    ],
    [
      "forbidden",
      { authorize: () => err("forbidden", "Your role does not allow this.") },
    ],
    [
      "internal_error",
      {
        handler: async () => {
          throw new Error("boom")
        },
      },
    ],
    [
      "workspace_gone",
      { handler: async () => err("workspace_gone", "The workspace is gone.") },
    ],
  ])(
    "section 8.1: a tool call that ends in %s counts that outcome once on the request",
    async (code, overrides) => {
      await callToolRaw(setup(overrides), "t", "fixture_tool")
      expect(countersOf(fake, "mcp_requests_total")).toEqual([
        { outcome: code },
      ])
      expect(fake.spans.find((s) => s.name === "mcp.request")).toMatchObject({
        attributes: { outcome: code },
      })
    }
  )

  it("section 8.1: an unknown tool name counts unknown_tool and emits no per-tool signal", async () => {
    await callToolRaw(setup(), "t", "does_not_exist")
    expect(countersOf(fake, "mcp_requests_total")).toEqual([
      { outcome: "unknown_tool" },
    ])
    expect(countersOf(fake, "mcp_tool_calls_total")).toEqual([])
  })
})

describe("mcp tool call", () => {
  it("section 8.1: a successful call logs mcp.tool.called, ends an mcp.<tool> span, counts it and records its duration", async () => {
    await callToolRaw(setup(), "t", "fixture_tool")
    expect(logsOf(fake, "mcp.tool.called")).toMatchObject([
      {
        level: "info",
        actor: { type: "mcp" },
        data: { tool: "fixture_tool", outcome: "ok" },
      },
    ])
    const [entry] = logsOf(fake, "mcp.tool.called")
    expect(entry.data?.durationMs).toEqual(expect.any(Number))
    expect(fake.spans.find((s) => s.name === "mcp.fixture_tool")).toMatchObject(
      { status: "ok", attributes: { tool: "fixture_tool", outcome: "ok" } }
    )
    expect(countersOf(fake, "mcp_tool_calls_total")).toEqual([
      { tool: "fixture_tool", outcome: "ok" },
    ])
    expect(fake.durations).toMatchObject([
      { name: "mcp_tool_duration_ms", attributes: { tool: "fixture_tool" } },
    ])
  })

  it.each([
    [
      "forbidden",
      { authorize: () => err("forbidden", "Your role does not allow this.") },
    ],
    [
      "no_membership",
      { authenticate: async () => err("no_membership", "Finish setup.") },
    ],
    [
      "workspace_gone",
      { handler: async () => err("workspace_gone", "The workspace is gone.") },
    ],
  ])(
    "section 8.1: a rejected call (%s) logs a warn with the code and counts outcome error",
    async (code, overrides) => {
      await callToolRaw(setup(overrides), "t", "fixture_tool")
      expect(logsOf(fake, "mcp.tool.called")).toMatchObject([
        {
          level: "warn",
          data: { tool: "fixture_tool", outcome: "error", code },
        },
      ])
      expect(countersOf(fake, "mcp_tool_calls_total")).toEqual([
        { tool: "fixture_tool", outcome: "error", code },
      ])
    }
  )

  it("section 8.1: a handler that throws logs an error without the thrown text, marks the span failed and leaks nothing", async () => {
    const endpoint = setup({
      handler: async () => {
        throw new Error(
          `database said no to ${HOSTILE} with token eyJhbGciOi.payload.signature`
        )
      },
    })
    await callToolRaw(endpoint, "t", "fixture_tool")
    expect(logsOf(fake, "mcp.tool.failed")).toMatchObject([
      {
        level: "error",
        data: { tool: "fixture_tool", code: "internal_error" },
      },
    ])
    expect(fake.spans.find((s) => s.name === "mcp.fixture_tool")?.status).toBe(
      "error"
    )
    expectNoPersonalData(fake, [HOSTILE, "eyJhbGciOi", "database said no"])
  })

  it("section 8: every field of every signal is allowlisted and no argument value or token is captured", async () => {
    const endpoint = setup()
    await callToolRaw(endpoint, `Bearer-secret-${HOSTILE}`, "fixture_tool", {
      note: HOSTILE,
    })
    expectAllowlisted(fake)
    expectNoPersonalData(fake, [HOSTILE, "Bearer-secret"])
  })
})
