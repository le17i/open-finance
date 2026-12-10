import { describe, expect, it } from "vitest"
import { err, ok, type Result } from "./result"

describe("Result", () => {
  it("Phase0: ok wraps data with ok true", () => {
    expect(ok({ id: 1 })).toEqual({ ok: true, data: { id: 1 } })
  })

  it("Phase0: ok keeps falsy data such as 0 and null", () => {
    expect(ok(0)).toEqual({ ok: true, data: 0 })
    expect(ok(null)).toEqual({ ok: true, data: null })
  })

  it("Phase0: err carries a stable code and a message", () => {
    expect(err("wallet_not_found", "Wallet not found")).toEqual({
      ok: false,
      error: { code: "wallet_not_found", message: "Wallet not found" },
    })
  })

  it("Phase0: the ok flag narrows the union", () => {
    const r: Result<number> = Math.random() > 2 ? err("x", "y") : ok(5)
    if (r.ok) {
      const n: number = r.data
      expect(n).toBe(5)
    } else {
      const code: string = r.error.code
      expect(code).toBe("unreachable")
    }
  })

  it("Phase0: err is assignable to any Result type", () => {
    const r: Result<string> = err("forbidden", "No access")
    expect(r.ok).toBe(false)
  })
})
