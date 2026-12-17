import "server-only"
import { Server } from "@modelcontextprotocol/sdk/server/index.js"
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type CallToolResult,
} from "@modelcontextprotocol/sdk/types.js"
import { z } from "zod"
import type { Result } from "@/lib/result"
import {
  createLogger,
  incrementCounter,
  recordDuration,
  withSpan,
  type Actor,
} from "@/server/observability"
import type { McpTool } from "./types"

/** What the route passes in; the server itself knows no feature. */
export type McpHandlerOptions<TCtx, TPermission extends string> = {
  tools: readonly McpTool<TCtx, TPermission>[]
  /** Verifies the bearer token and builds the context. Errors: `unauthenticated`, `no_membership`. A throw is answered with a fixed 500. */
  authenticate: (request: Request) => Promise<Result<TCtx>>
  /** Checks the context's role against a tool's permission. Error: `forbidden`. */
  authorize: (ctx: TCtx, permission: TPermission) => Result<null>
  /** Absolute URL of the protected resource metadata, sent in the 401 challenge. */
  resourceMetadataUrl: string
  serverInfo: { name: string; version: string }
  /**
   * Names the caller for logs: the user id and the OAuth client id, both opaque.
   * Without it, log lines carry an anonymous `mcp` actor.
   */
  describeCaller?: (ctx: TCtx) => { userId?: string; clientId?: string }
  /**
   * Answers a request that needs no transport (for example a method the stateless
   * server does not serve) once the caller is authenticated. Return `undefined` to
   * let the transport handle it. The request is still authenticated exactly once.
   */
  answerAuthenticated?: (request: Request) => Response | undefined
}

/** Both the 401 body and the tool errors are fixed text: nothing reveals why a call failed. */
const UNAUTHORIZED_BODY = JSON.stringify({
  error: "unauthorized",
  error_description: "A valid access token is required.",
})
/** The 500 body is fixed too: a storage failure never leaks its text or looks like a sign-in problem. */
const INTERNAL_ERROR_BODY = JSON.stringify({
  error: "internal_error",
  error_description: "Something went wrong. Try again later.",
})
const log = createLogger("mcp.server")
const INTERNAL_ERROR = "Something went wrong. Try again later."

/**
 * Writes a `Result` in the MCP tool shape: JSON text, `isError` on failure.
 *
 * @param result - The outcome of a guard or a handler.
 * @returns The tool result.
 */
function toToolResult(result: Result<unknown>): CallToolResult {
  if (result.ok) {
    return { content: [{ type: "text", text: JSON.stringify(result.data) }] }
  }
  return {
    isError: true,
    content: [{ type: "text", text: JSON.stringify(result.error) }],
  }
}

function failure(code: string, message: string): CallToolResult {
  return toToolResult({ ok: false, error: { code, message } })
}

/**
 * Builds the Streamable HTTP handler of the MCP server (stateless: one fresh
 * server per request). Guard order per tool call: authenticate, no_membership,
 * permission, input validation, handler.
 *
 * @param options - Tools, the two guards and the metadata URL.
 * @returns A function from a request to a response.
 */
export function createMcpHandler<TCtx, TPermission extends string>(
  options: McpHandlerOptions<TCtx, TPermission>
): (request: Request) => Promise<Response> {
  const {
    tools,
    authenticate,
    authorize,
    resourceMetadataUrl,
    serverInfo,
    describeCaller,
    answerAuthenticated,
  } = options
  const byName = new Map(tools.map((tool) => [tool.name, tool]))

  const unauthorized = () =>
    new Response(UNAUTHORIZED_BODY, {
      status: 401,
      headers: {
        "content-type": "application/json",
        "www-authenticate": `Bearer resource_metadata="${resourceMetadataUrl}"`,
      },
    })

  const internalError = () =>
    new Response(INTERNAL_ERROR_BODY, {
      status: 500,
      headers: { "content-type": "application/json" },
    })

  // Guards in order, then the handler. Throws only when the handler throws.
  async function execute(
    access: Result<TCtx>,
    tool: McpTool<TCtx, TPermission>,
    args: unknown
  ): Promise<{ result: CallToolResult; code?: string }> {
    const rejected = (result: Result<never>) => ({
      result: toToolResult(result),
      code: result.ok ? undefined : result.error.code,
    })
    if (!access.ok) return rejected(access)
    const allowed = authorize(access.data, tool.permission)
    if (!allowed.ok) return rejected(allowed)
    const input = tool.inputSchema.safeParse(args ?? {})
    if (!input.success) {
      return {
        result: failure(
          "invalid_input",
          "The input does not match the schema."
        ),
        code: "invalid_input",
      }
    }
    const result = await tool.handler(access.data, input.data)
    return {
      result: toToolResult(result),
      code: result.ok ? undefined : result.error.code,
    }
  }

  async function callTool(
    access: Result<TCtx>,
    name: string,
    args: unknown,
    request: { outcome: string }
  ): Promise<CallToolResult> {
    const tool = byName.get(name)
    if (!tool) {
      request.outcome = "unknown_tool"
      return failure("unknown_tool", "This tool does not exist.")
    }
    const caller = access.ok ? describeCaller?.(access.data) : undefined
    const actor: Actor = caller?.userId
      ? { type: "user", id: caller.userId }
      : { type: "mcp" }
    const started = performance.now()
    let run: { result: CallToolResult; code?: string }
    let failed = false
    try {
      run = await withSpan(
        `mcp.${tool.name}`,
        { tool: tool.name },
        async (span) => {
          try {
            const done = await execute(access, tool, args)
            span.setAttributes(
              done.code
                ? { outcome: "error", code: done.code }
                : { outcome: "ok" }
            )
            return done
          } catch (error) {
            span.setAttributes({ outcome: "error", code: "internal_error" })
            throw error
          }
        }
      )
    } catch {
      // Never forward the thrown text: it may carry internals, and it is never logged.
      failed = true
      run = {
        result: failure("internal_error", INTERNAL_ERROR),
        code: "internal_error",
      }
    }
    const durationMs = Math.round(performance.now() - started)
    const outcome = run.code ? "error" : "ok"
    request.outcome = run.code ?? "ok"
    const data = {
      tool: tool.name,
      outcome,
      durationMs,
      ...(run.code ? { code: run.code } : {}),
      ...(caller?.clientId ? { clientId: caller.clientId } : {}),
    }
    if (failed) {
      log.error({
        action: "mcp.tool.failed",
        actor,
        message: "An MCP tool failed.",
        data,
      })
    } else {
      log[run.code ? "warn" : "info"]({
        action: "mcp.tool.called",
        actor,
        message: "An MCP tool was called.",
        data,
      })
    }
    incrementCounter("mcp_tool_calls_total", {
      tool: tool.name,
      outcome,
      ...(run.code ? { code: run.code } : {}),
    })
    recordDuration("mcp_tool_duration_ms", durationMs, { tool: tool.name })
    return run.result
  }

  function buildServer(
    access: Result<TCtx>,
    request: { outcome: string }
  ): Server {
    const server = new Server(serverInfo, { capabilities: { tools: {} } })
    server.setRequestHandler(ListToolsRequestSchema, () => ({
      tools: tools.map((tool) => ({
        name: tool.name,
        title: tool.title,
        description: tool.description,
        inputSchema: z.toJSONSchema(tool.inputSchema, { io: "input" }),
        annotations: tool.annotations,
      })),
    }))
    server.setRequestHandler(CallToolRequestSchema, (call) =>
      callTool(access, call.params.name, call.params.arguments, request)
    )
    return server
  }

  return (request) =>
    withSpan("mcp.request", {}, async (span) => {
      const tracked = { outcome: "ok" }
      const finish = (response: Response) => {
        span.setAttributes({ outcome: tracked.outcome })
        incrementCounter("mcp_requests_total", { outcome: tracked.outcome })
        return response
      }
      let access: Result<TCtx>
      try {
        access = await authenticate(request)
      } catch {
        // A throw is a server failure (for example storage), not a bad token: no 401 challenge.
        // The error text is never logged or returned.
        tracked.outcome = "internal_error"
        log.error({
          action: "mcp.request.failed",
          actor: { type: "mcp" },
          message: "MCP request failed while authenticating.",
          data: { code: "internal_error" },
        })
        return finish(internalError())
      }
      if (!access.ok && access.error.code === "unauthenticated") {
        tracked.outcome = "unauthenticated"
        log.warn({
          action: "mcp.request.rejected",
          actor: { type: "mcp" },
          message: "MCP request rejected: no valid token.",
          data: { code: "unauthenticated" },
        })
        return finish(unauthorized())
      }
      const answer = answerAuthenticated?.(request)
      if (answer) {
        tracked.outcome = "method_not_allowed"
        return finish(answer)
      }
      const server = buildServer(access, tracked)
      const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      })
      await server.connect(transport)
      return finish(await transport.handleRequest(request))
    })
}
