import "server-only"
import type { z } from "zod"
import type { Result } from "@/lib/result"

/** MCP tool annotations every tool must declare (docs/mcp/TOOLS.md). */
export type McpToolAnnotations = {
  readOnlyHint: boolean
  destructiveHint: boolean
  idempotentHint: boolean
  openWorldHint: boolean
}

/**
 * A tool as a feature declares it in `mcp.ts`. Generic over the caller's
 * context and permission names so `src/server/mcp` imports no feature.
 */
export type McpTool<TCtx = unknown, TPermission extends string = string> = {
  /** Unique across the server, `<feature>_<verb>` in snake_case. */
  name: string
  title: string
  description: string
  inputSchema: z.ZodObject
  /** The permission the caller's role must hold; checked before the handler runs. */
  permission: TPermission
  annotations: McpToolAnnotations
  /** Receives the context and the input already parsed with `inputSchema`. */
  handler: (ctx: TCtx, input: unknown) => Promise<Result<unknown>>
}

/** What a feature's `mcp.ts` exports. */
export type McpFeatureModule<
  TCtx = unknown,
  TPermission extends string = string,
> = {
  tools: readonly McpTool<TCtx, TPermission>[]
}
