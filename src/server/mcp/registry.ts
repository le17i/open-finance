import "server-only"
import type { McpFeatureModule, McpTool } from "./types"

/**
 * Collects the tools of every feature's `mcp.ts` into one list.
 *
 * @param modules - Each feature's `mcp.ts` exports.
 * @returns All tools in module order.
 * @throws When two tools share a name.
 */
export function collectTools(
  modules: readonly McpFeatureModule[]
): readonly McpTool[] {
  void modules
  throw new Error("not implemented")
}

/** Every tool the server exposes; the only file that imports features' `mcp.ts`. */
export const tools: readonly McpTool[] = []
