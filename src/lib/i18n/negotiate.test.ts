import { describe, expect, it } from "vitest"
import { negotiateLocale } from "./negotiate"

describe("negotiateLocale", () => {
  it("AC-26: Portuguese of any region gives pt-BR", () => {
    expect(negotiateLocale("pt-BR")).toBe("pt-BR")
    expect(negotiateLocale("pt-PT,pt;q=0.9")).toBe("pt-BR")
    expect(negotiateLocale("pt")).toBe("pt-BR")
    expect(negotiateLocale("PT-br")).toBe("pt-BR")
    expect(negotiateLocale("fr-FR,pt;q=0.5")).toBe("pt-BR")
  })

  it("AC-27: French, English or a missing header gives en-US", () => {
    expect(negotiateLocale("fr-FR")).toBe("en-US")
    expect(negotiateLocale("en-GB,en;q=0.9")).toBe("en-US")
    expect(negotiateLocale(null)).toBe("en-US")
    expect(negotiateLocale(undefined)).toBe("en-US")
    expect(negotiateLocale("")).toBe("en-US")
    expect(negotiateLocale("*")).toBe("en-US")
  })

  it("AC-26: the quality parameter name is case-insensitive", () => {
    expect(negotiateLocale("pt-BR;Q=1,en;q=0.5")).toBe("pt-BR")
    expect(negotiateLocale("pt-BR;Q=0.8,en;Q=0.9")).toBe("en-US")
    expect(negotiateLocale("pt-BR;Q=0.8,en;q=0.9")).toBe(
      negotiateLocale("pt-BR;q=0.8,en;q=0.9")
    )
  })

  it("AC-26: pt wins only when ranked above every en tag", () => {
    expect(negotiateLocale("en-US,pt-BR;q=0.9")).toBe("en-US")
    expect(negotiateLocale("pt-BR;q=0.8,en;q=0.9")).toBe("en-US")
    expect(negotiateLocale("en;q=0.5,pt-BR;q=0.8")).toBe("pt-BR")
    // Equal weights keep the header's order.
    expect(negotiateLocale("pt-BR,en-US")).toBe("pt-BR")
    expect(negotiateLocale("en-US,pt-BR")).toBe("en-US")
  })

  it("AC-26: a pt tag with q=0 is refused, not preferred", () => {
    expect(negotiateLocale("pt-BR;q=0")).toBe("en-US")
    expect(negotiateLocale("pt;q=0.000,fr")).toBe("en-US")
  })

  it("T-16: malformed entries are ignored and never throw", () => {
    expect(negotiateLocale("pt-BR;q=abc")).toBe("en-US")
    expect(negotiateLocale("pt-BR;q=2")).toBe("en-US")
    expect(negotiateLocale("<script>,pt;;,;q=1")).toBe("en-US")
    expect(negotiateLocale(",,, ;  ,pt-BR")).toBe("pt-BR")
  })

  it("T-16: a 10 KB header is bounded and still resolves", () => {
    expect(negotiateLocale("x".repeat(10_000))).toBe("en-US")
    expect(negotiateLocale(`${"fr,".repeat(5_000)}pt-BR`)).toBe("en-US")
    expect(negotiateLocale(`pt-BR,${"fr,".repeat(5_000)}`)).toBe("pt-BR")
  })
})
