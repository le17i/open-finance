import { describe, expect, it } from "vitest"
import nextConfig from "../../../next.config"
import { securityHeaders } from "./headers"

describe("next.config.ts security wiring (F-02)", () => {
  it("F-02: poweredByHeader is disabled", () => {
    expect(nextConfig.poweredByHeader).toBe(false)
  })

  it("F-02: headers() applies securityHeaders to every route", async () => {
    expect(nextConfig.headers).toBeTypeOf("function")
    const rules = await nextConfig.headers!()
    const rule = rules.find((r) => r.source === "/:path*")
    expect(rule, "no rule for /:path*").toBeDefined()
    expect(rule!.headers).toEqual(
      securityHeaders({ production: process.env.NODE_ENV === "production" })
    )
  })
})
