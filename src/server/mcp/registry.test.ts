import { describe, expect, it } from "vitest"
import { z } from "zod"
import { ok } from "@/lib/result"
import { collectTools } from "./registry"
import type { McpFeatureModule, McpTool } from "./types"

function tool(name: string): McpTool {
  return {
    name,
    title: name,
    description: `The ${name} tool.`,
    inputSchema: z.object({}),
    permission: "thing:read",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    handler: async () => ok(null),
  }
}

describe("collectTools", () => {
  it("AC-16: collects the tools of every feature module in order", () => {
    const modules: McpFeatureModule[] = [
      { tools: [tool("a_one"), tool("a_two")] },
      { tools: [] },
      { tools: [tool("b_one")] },
    ]
    expect(collectTools(modules).map((t) => t.name)).toEqual([
      "a_one",
      "a_two",
      "b_one",
    ])
  })

  it("AC-16: no modules give no tools", () => {
    expect(collectTools([])).toEqual([])
  })

  it("AC-16: two tools with the same name are a startup error", () => {
    expect(() =>
      collectTools([{ tools: [tool("a_one")] }, { tools: [tool("a_one")] }])
    ).toThrow(/duplicate/i)
  })
})
