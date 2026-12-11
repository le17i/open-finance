import { describe, expect, it } from "vitest"
import { createFakeLoggerFactory } from "./fake"

describe("createFakeLoggerFactory", () => {
  it("R-11: collects entries in call order with level and context", () => {
    const { createLogger, entries } = createFakeLoggerFactory()
    const actor = { type: "system", id: undefined } as const
    createLogger("a.service").info({ action: "x.one", actor, message: "one" })
    createLogger("b.queries").error({ action: "x.two", actor, message: "two" })
    expect(entries.map((e) => [e.level, e.context, e.action])).toEqual([
      ["info", "a.service", "x.one"],
      ["error", "b.queries", "x.two"],
    ])
  })

  it("R-9: captured data is redacted like the real logger", () => {
    const { createLogger, entries } = createFakeLoggerFactory()
    createLogger("a.b").info({
      action: "x.y",
      actor: { type: "system" },
      message: "m",
      // @ts-expect-error the types forbid `email`; the runtime still redacts it
      data: { email: "a@b.co", walletId: "w1" },
    })
    expect(entries[0].data).toEqual({ email: "[redacted]", walletId: "w1" })
  })
})
