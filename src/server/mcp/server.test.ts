/**
 * Unit tests for the generic MCP server (ADR-0001, Phase 4, section 4.4). No
 * database and no feature: the guards are fakes, the client is the SDK's.
 *
 * Contract backend must follow (`createMcpHandler` in `server.ts`):
 * - Stateless Streamable HTTP over the SDK's web-standard transport; one server
 *   per request; `GET` and `DELETE` need no session and may answer 405.
 * - Per HTTP request, `authenticate(request)` runs once, first, for every
 *   JSON-RPC method. `unauthenticated` (or a throw) -> 401 with
 *   `WWW-Authenticate: Bearer resource_metadata="<resourceMetadataUrl>"`.
 *   Any other error (`no_membership`) lets the protocol work (initialize,
 *   tools/list) but every `tools/call` returns that error.
 * - `tools/call` order: authenticate, no_membership, `authorize(ctx,
 *   tool.permission)`, input validation with `tool.inputSchema`, handler.
 *   A failing step returns `{ isError: true, content: [{ type: "text", text:
 *   JSON.stringify({ code, message }) }] }` and the later steps never run.
 * - A handler `Result` that is not ok returns its own code; a throw returns
 *   `internal_error` with a fixed message (never the thrown text). Success is
 *   the data as JSON text.
 */
import { describe, expect, it, vi } from "vitest"
import { z } from "zod"
import {
  callToolRaw,
  connectMcp,
  outcomeOf,
  postJsonRpc,
} from "@tests/helpers/mcp-client"
import { err, ok, type Result } from "@/lib/result"
import { createMcpHandler } from "./server"
import type { McpTool, McpToolAnnotations } from "./types"

type FakeCtx = { role: string }

const METADATA_URL = "https://app.example/api/mcp/oauth-protected-resource"
const ANNOTATIONS: McpToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
}

function setup(
  overrides: {
    authenticate?: (request: Request) => Promise<Result<FakeCtx>>
    authorize?: (ctx: FakeCtx, permission: string) => Result<null>
    handler?: McpTool<FakeCtx>["handler"]
  } = {}
) {
  const order: string[] = []
  const handler = vi.fn<McpTool<FakeCtx>["handler"]>(
    overrides.handler ?? (async () => ok({ done: true }))
  )
  const authenticate = vi.fn(
    overrides.authenticate ?? (async () => ok<FakeCtx>({ role: "owner" }))
  )
  const authorize = vi.fn(overrides.authorize ?? (() => ok(null)))
  const tool: McpTool<FakeCtx> = {
    name: "fixture_tool",
    title: "Fixture",
    description: "A fixture tool.",
    inputSchema: z.object({ n: z.number().int().max(5) }),
    permission: "thing:do",
    annotations: ANNOTATIONS,
    handler: (ctx, input) => {
      order.push("handler")
      return handler(ctx, input)
    },
  }
  const endpoint = createMcpHandler<FakeCtx, string>({
    tools: [tool],
    authenticate: (request) => {
      order.push("authenticate")
      return authenticate(request)
    },
    authorize: (ctx, permission) => {
      order.push("authorize")
      return authorize(ctx, permission)
    },
    resourceMetadataUrl: METADATA_URL,
    serverInfo: { name: "test", version: "0.0.0" },
  })
  return { endpoint, handler, authenticate, authorize, order }
}

async function call(
  endpoint: ReturnType<typeof setup>["endpoint"],
  args: Record<string, unknown> = { n: 1 }
) {
  const client = await connectMcp(endpoint, "any-token")
  try {
    return outcomeOf(
      (await client.callTool({
        name: "fixture_tool",
        arguments: args,
      })) as never
    )
  } finally {
    await client.close()
  }
}

describe("createMcpHandler: authentication", () => {
  it.each([
    ["unauthenticated", async () => err<FakeCtx>("unauthenticated", "no")],
  ])(
    "AC-17: %s returns 401 with the resource_metadata challenge and nothing runs",
    async (_label, authenticate) => {
      const { endpoint, handler, authorize } = setup({ authenticate })
      const response = await callToolRaw(endpoint, "t", "fixture_tool", {
        n: 1,
      })
      expect(response.status).toBe(401)
      expect(response.headers.get("www-authenticate")).toBe(
        `Bearer resource_metadata="${METADATA_URL}"`
      )
      expect(authorize).not.toHaveBeenCalled()
      expect(handler).not.toHaveBeenCalled()
    }
  )

  it.each(["tools/call", "initialize", "tools/list"])(
    "AC-17: a throwing authenticate (storage failure) on %s returns a fixed 500, not the 401 challenge, and nothing runs",
    async (method) => {
      const { endpoint, handler, authorize } = setup({
        authenticate: async (): Promise<Result<FakeCtx>> => {
          throw new Error(
            "connection refused: db.internal:5432 jane@example.com"
          )
        },
      })
      const response = await postJsonRpc(endpoint, "t", {
        method,
        params:
          method === "tools/call"
            ? { name: "fixture_tool", arguments: { n: 1 } }
            : {},
      })
      expect(response.status).toBe(500)
      expect(response.headers.get("www-authenticate")).toBeNull()
      expect(response.headers.get("content-type")).toContain("application/json")
      const body = await response.text()
      expect(JSON.parse(body)).toEqual({
        error: "internal_error",
        error_description: "Something went wrong. Try again later.",
      })
      expect(body).not.toContain("connection refused")
      expect(authorize).not.toHaveBeenCalled()
      expect(handler).not.toHaveBeenCalled()
    }
  )

  it.each(["initialize", "tools/list", "ping"])(
    "AC-17: %s is guarded too when the caller is unauthenticated",
    async (method) => {
      const { endpoint } = setup({
        authenticate: async () => err("unauthenticated", "no"),
      })
      const response = await postJsonRpc(endpoint, undefined, { method })
      expect(response.status).toBe(401)
    }
  )

  it("AC-17: authenticate receives the request, so the route reads the Authorization header", async () => {
    const { endpoint, authenticate } = setup()
    await callToolRaw(endpoint, "my-token", "fixture_tool", { n: 1 })
    const request = authenticate.mock.calls[0][0]
    expect(request.headers.get("authorization")).toBe("Bearer my-token")
  })

  it("AC-12: no_membership still lets the client connect and list tools, then every call fails with no_membership", async () => {
    const { endpoint, authorize, handler } = setup({
      authenticate: async () => err("no_membership", "no workspace"),
    })
    const client = await connectMcp(endpoint, "t")
    expect((await client.listTools()).tools).toHaveLength(1)
    await client.close()
    expect(await call(endpoint)).toEqual({ ok: false, code: "no_membership" })
    expect(authorize).not.toHaveBeenCalled()
    expect(handler).not.toHaveBeenCalled()
  })
})

describe("createMcpHandler: guard order", () => {
  it("AC-18: the order is authenticate, authorize, handler", async () => {
    const { endpoint, order } = setup()
    await call(endpoint)
    expect(order).toEqual(
      expect.arrayContaining(["authenticate", "authorize", "handler"])
    )
    expect(order.indexOf("authenticate")).toBeLessThan(
      order.indexOf("authorize")
    )
    expect(order.indexOf("authorize")).toBeLessThan(order.indexOf("handler"))
  })

  it("AC-18: authorize receives the context and the permission the tool declares", async () => {
    const { endpoint, authorize } = setup()
    await call(endpoint)
    expect(authorize).toHaveBeenCalledWith({ role: "owner" }, "thing:do")
  })

  it("AC-18: forbidden stops before input validation and the handler", async () => {
    const { endpoint, handler } = setup({
      authorize: () =>
        err("forbidden", "Your role does not allow this action."),
    })
    expect(await call(endpoint, { n: 999 })).toEqual({
      ok: false,
      code: "forbidden",
    })
    expect(handler).not.toHaveBeenCalled()
  })

  it.each([
    ["a wrong type", { n: "x" }],
    ["a value over the limit", { n: 6 }],
    ["a missing field", {}],
  ])(
    "AC-18: %s returns invalid_input and the handler does not run",
    async (_label, args) => {
      const { endpoint, handler } = setup()
      expect(await call(endpoint, args)).toEqual({
        ok: false,
        code: "invalid_input",
      })
      expect(handler).not.toHaveBeenCalled()
    }
  )

  it("AC-18: the handler gets the context and the parsed input", async () => {
    const { endpoint, handler } = setup()
    await call(endpoint, { n: 3 })
    expect(handler).toHaveBeenCalledWith({ role: "owner" }, { n: 3 })
  })
})

describe("createMcpHandler: handler outcomes", () => {
  it("AC-16: a successful result is returned as JSON data", async () => {
    const { endpoint } = setup({ handler: async () => ok({ answer: 42 }) })
    expect(await call(endpoint)).toEqual({ ok: true, data: { answer: 42 } })
  })

  it("AC-18: a failed result keeps its own code", async () => {
    const { endpoint } = setup({
      handler: async () => err("not_found", "Nothing there."),
    })
    expect(await call(endpoint)).toEqual({ ok: false, code: "not_found" })
  })

  it("AC-18: a throwing handler returns internal_error and never leaks the thrown text", async () => {
    const { endpoint } = setup({
      handler: async () => {
        throw new Error("password=hunter2 at /srv/app/secret.ts")
      },
    })
    const client = await connectMcp(endpoint, "t")
    const result = await client.callTool({
      name: "fixture_tool",
      arguments: { n: 1 },
    })
    await client.close()
    expect(outcomeOf(result as never)).toEqual({
      ok: false,
      code: "internal_error",
    })
    expect(JSON.stringify(result)).not.toContain("hunter2")
  })

  it("AC-16: tools/list carries the title, description and annotations of the tool", async () => {
    const { endpoint } = setup()
    const client = await connectMcp(endpoint, "t")
    const { tools } = await client.listTools()
    await client.close()
    expect(tools).toHaveLength(1)
    expect(tools[0]).toMatchObject({
      name: "fixture_tool",
      description: "A fixture tool.",
      annotations: ANNOTATIONS,
    })
  })
})
