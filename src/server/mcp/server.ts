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
import type { McpTool } from "./types"

/** What the route passes in; the server itself knows no feature. */
export type McpHandlerOptions<TCtx, TPermission extends string> = {
  tools: readonly McpTool<TCtx, TPermission>[]
  /** Verifies the bearer token and builds the context. Errors: `unauthenticated`, `no_membership`. */
  authenticate: (request: Request) => Promise<Result<TCtx>>
  /** Checks the context's role against a tool's permission. Error: `forbidden`. */
  authorize: (ctx: TCtx, permission: TPermission) => Result<null>
  /** Absolute URL of the protected resource metadata, sent in the 401 challenge. */
  resourceMetadataUrl: string
  serverInfo: { name: string; version: string }
}

/** Both the 401 body and the tool errors are fixed text: nothing reveals why a call failed. */
const UNAUTHORIZED_BODY = JSON.stringify({
  error: "unauthorized",
  error_description: "A valid access token is required.",
})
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
  const { tools, authenticate, authorize, resourceMetadataUrl, serverInfo } =
    options
  const byName = new Map(tools.map((tool) => [tool.name, tool]))

  const unauthorized = () =>
    new Response(UNAUTHORIZED_BODY, {
      status: 401,
      headers: {
        "content-type": "application/json",
        "www-authenticate": `Bearer resource_metadata="${resourceMetadataUrl}"`,
      },
    })

  async function callTool(
    access: Result<TCtx>,
    name: string,
    args: unknown
  ): Promise<CallToolResult> {
    const tool = byName.get(name)
    if (!tool) return failure("unknown_tool", "This tool does not exist.")
    if (!access.ok) return toToolResult(access)
    const allowed = authorize(access.data, tool.permission)
    if (!allowed.ok) return toToolResult(allowed)
    const input = tool.inputSchema.safeParse(args ?? {})
    if (!input.success) {
      return failure("invalid_input", "The input does not match the schema.")
    }
    try {
      return toToolResult(await tool.handler(access.data, input.data))
    } catch {
      // Never forward the thrown text: it may carry internals.
      return failure("internal_error", INTERNAL_ERROR)
    }
  }

  function buildServer(access: Result<TCtx>): Server {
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
    server.setRequestHandler(CallToolRequestSchema, (request) =>
      callTool(access, request.params.name, request.params.arguments)
    )
    return server
  }

  return async (request) => {
    let access: Result<TCtx>
    try {
      access = await authenticate(request)
    } catch {
      return unauthorized()
    }
    if (!access.ok && access.error.code === "unauthenticated") {
      return unauthorized()
    }
    const server = buildServer(access)
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    })
    await server.connect(transport)
    return transport.handleRequest(request)
  }
}
