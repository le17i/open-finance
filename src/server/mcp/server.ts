import "server-only"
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

/**
 * Builds the Streamable HTTP handler of the MCP server (stateless: one fresh
 * server per request).
 *
 * @param options - Tools, the two guards and the metadata URL.
 * @returns A function from a request to a response.
 */
export function createMcpHandler<TCtx, TPermission extends string>(
  options: McpHandlerOptions<TCtx, TPermission>
): (request: Request) => Promise<Response> {
  void options
  throw new Error("not implemented")
}
