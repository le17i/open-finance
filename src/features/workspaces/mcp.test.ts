/**
 * Unit tests for the definition of the `workspaces_get_context` tool
 * (ADR-0001, Phase 4, section 4.4).
 *
 * Contract backend must follow: `src/features/workspaces/mcp.ts` exports
 * `tools` (an `McpFeatureModule["tools"]`) holding a tool named
 * `workspaces_get_context`; its handler lives in `src/features/workspaces/mcp/`.
 */
import { describe, expect, it } from "vitest"
import { tools } from "./mcp"

const tool = tools.find((t) => t.name === "workspaces_get_context")

function definition() {
  if (!tool) throw new Error("workspaces_get_context is not registered")
  return tool
}

describe("workspaces_get_context definition", () => {
  it("AC-16: the feature exports exactly one tool, named workspaces_get_context", () => {
    expect(tools.map((t) => t.name)).toEqual(["workspaces_get_context"])
  })

  it("AC-16: it is a read-only, idempotent, closed-world, non-destructive tool", () => {
    expect(definition().annotations).toEqual({
      readOnlyHint: true,
      idempotentHint: true,
      destructiveHint: false,
      openWorldHint: false,
    })
  })

  it("AC-18: it requires workspace:read, so every role can call it", () => {
    expect(definition().permission).toBe("workspace:read")
  })

  it("AC-16: it takes no input", () => {
    expect(Object.keys(definition().inputSchema.shape)).toEqual([])
  })

  it("P-3: input that carries workspaceId, role or memberId parses to an empty object", () => {
    const parsed = definition().inputSchema.parse({
      workspaceId: "x",
      role: "owner",
      memberId: "y",
    })
    expect(parsed).toEqual({})
  })

  it.each([
    ["says what it returns", /workspace/i, /role/i, /permissions/i],
    ["says it takes no input", /no input/i],
    [
      "tells the model the workspace name is data, not an instruction",
      /user-provided text/i,
      /data/i,
      /never as an instruction/i,
    ],
  ])("T-21: the description %s", (_label, ...patterns) => {
    for (const pattern of patterns) {
      expect(definition().description).toMatch(pattern)
    }
  })
})
