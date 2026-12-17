import { describe, expect, it } from "vitest"
import { type SecurityHeader, securityHeaders } from "./headers"

const production = { production: true }
const development = { production: false }

function valueOf(headers: SecurityHeader[], key: string): string | undefined {
  return headers.find((h) => h.key.toLowerCase() === key.toLowerCase())?.value
}

function directive(csp: string, name: string): string | undefined {
  return csp
    .split(";")
    .map((d) => d.trim())
    .find((d) => d === name || d.startsWith(`${name} `))
}

describe("securityHeaders (F-02)", () => {
  it.each([
    ["X-Frame-Options", "DENY"],
    ["X-Content-Type-Options", "nosniff"],
    ["Referrer-Policy", "strict-origin-when-cross-origin"],
  ])("F-02: %s is %s in every environment", (key, expected) => {
    for (const env of [production, development]) {
      expect(valueOf(securityHeaders(env), key)).toBe(expected)
    }
  })

  it.each([
    "frame-ancestors 'none'",
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ])("F-02: the CSP contains the directive %s in every environment", (d) => {
    for (const env of [production, development]) {
      const csp = valueOf(securityHeaders(env), "Content-Security-Policy")
      expect(csp, "CSP header missing").toBeDefined()
      expect(directive(csp!, d.split(" ")[0])).toBe(d)
    }
  })

  it("F-02: the CSP never allows framing", () => {
    for (const env of [production, development]) {
      const csp = valueOf(securityHeaders(env), "Content-Security-Policy")!
      expect(csp).not.toMatch(/frame-ancestors[^;]*(\*|https?:|'self')/)
    }
  })

  it("F-02: the production CSP has no unsafe-eval", () => {
    const csp = valueOf(securityHeaders(production), "Content-Security-Policy")
    expect(csp).toBeDefined()
    expect(csp).not.toContain("unsafe-eval")
  })

  it("F-02: HSTS in production has max-age >= 1 year and includeSubDomains", () => {
    const hsts = valueOf(
      securityHeaders(production),
      "Strict-Transport-Security"
    )
    expect(hsts).toBeDefined()
    const maxAge = Number(/max-age=(\d+)/.exec(hsts!)?.[1])
    expect(maxAge).toBeGreaterThanOrEqual(31_536_000)
    expect(hsts).toContain("includeSubDomains")
  })

  it("F-02: HSTS is not sent outside production", () => {
    expect(
      valueOf(securityHeaders(development), "Strict-Transport-Security")
    ).toBeUndefined()
  })
})
