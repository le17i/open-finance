import "server-only"
import type { McpFeatureModule, McpTool } from "./types"
import { tools as workspaces } from "@/features/workspaces/mcp"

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
  const seen = new Set<string>()
  const collected: McpTool[] = []
  for (const tool of modules.flatMap((m) => m.tools)) {
    if (seen.has(tool.name)) {
      throw new Error(`Duplicate MCP tool name: ${tool.name}`)
    }
    seen.add(tool.name)
    collected.push(tool)
  }
  return collected
}

/** Every tool the server exposes; the only file that imports features' `mcp.ts`. */
export const tools: readonly McpTool[] = collectTools([{ tools: workspaces }])
