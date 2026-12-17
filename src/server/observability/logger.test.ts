import { describe, expect, expectTypeOf, it } from "vitest"
import { buildLoggerFactory, type LogCall } from "./logger"
import { logEntrySchema } from "./schema"

function setup(level: "trace" | "info" = "trace") {
  const lines: string[] = []
  const createLogger = buildLoggerFactory({
    level,
    service: "open-finance-test",
    destination: { write: (line) => lines.push(line) },
  })
  const entries = () =>
    lines.map((l) => JSON.parse(l) as Record<string, unknown>)
  return { createLogger, lines, entries }
}

const call: LogCall = {
  action: "statement.close",
  actor: { type: "user", id: "u1" },
  message: "Statement closed",
  data: { walletId: "w1", amount: 1500 },
}

describe("logger", () => {
  it("R-7: writes one JSON line with every field", () => {
    const { createLogger, lines, entries } = setup()
    createLogger("transactions.service").info(call)
    expect(lines).toHaveLength(1)
    const entry = logEntrySchema.parse(entries()[0])
    expect(entry).toMatchObject({
      level: "info",
      context: "transactions.service",
      action: "statement.close",
      actor: { type: "user", id: "u1" },
      message: "Statement closed",
      data: { walletId: "w1", amount: 1500 },
      service: "open-finance-test",
    })
    expect(entry.timestamp).toBe(new Date(entry.timestamp).toISOString())
  })

  it("R-7: every line gets its own id", () => {
    const { createLogger, entries } = setup()
    const log = createLogger("a.b")
    log.info(call)
    log.info(call)
    const [first, second] = entries()
    expect(first.id).not.toBe(second.id)
  })

  it("R-7: has no pino extras such as pid, hostname or numeric level", () => {
    const { createLogger, entries } = setup()
    createLogger("a.b").warn(call)
    expect(Object.keys(entries()[0]).sort()).toEqual(
      [
        "action",
        "actor",
        "context",
        "data",
        "id",
        "level",
        "message",
        "service",
        "spanId",
        "timestamp",
        "traceId",
      ].sort()
    )
  })

  it("R-7: levels below the configured one are dropped", () => {
    const { createLogger, lines } = setup("info")
    const log = createLogger("a.b")
    log.debug(call)
    log.trace(call)
    log.info(call)
    log.error(call)
    expect(lines).toHaveLength(2)
  })

  it.each(["trace", "debug", "info", "warn", "error", "fatal"] as const)(
    "R-7: %s writes its own level name",
    (level) => {
      const { createLogger, entries } = setup()
      createLogger("a.b")[level](call)
      expect(entries()[0].level).toBe(level)
    }
  )

  it("R-7: omits data when the call has none", () => {
    const { createLogger, entries } = setup()
    createLogger("a.b").info({ ...call, data: undefined })
    expect(entries()[0]).not.toHaveProperty("data")
  })

  it("R-8: trace ids are null outside a span", () => {
    const { createLogger, entries } = setup()
    createLogger("a.b").info(call)
    expect(entries()[0]).toMatchObject({ traceId: null, spanId: null })
  })

  it("R-9: personal data in data is redacted, ids and amounts are kept", () => {
    const { createLogger, lines, entries } = setup()
    createLogger("a.b").info({
      ...call,
      // @ts-expect-error the types forbid `email`; the runtime still redacts it
      data: { walletId: "w1", amount: 10, email: "jane@example.com" },
    })
    expect(entries()[0].data).toEqual({
      walletId: "w1",
      amount: 10,
      email: "[redacted]",
    })
    expect(lines[0]).not.toContain("jane@example.com")
  })

  it("R-9: a number inside a message is scrubbed", () => {
    const { createLogger, lines } = setup()
    createLogger("a.b").info({ ...call, message: "paid 4111 1111 1111 1111" })
    expect(lines[0]).not.toContain("4111")
  })

  it("R-7: the call type needs action, actor and message", () => {
    const { createLogger } = setup()
    const log = createLogger("a.b")
    // @ts-expect-error action is required
    log.info({ actor: call.actor, message: "x" })
    // @ts-expect-error message is required
    log.info({ action: "a.b", actor: call.actor })
    // @ts-expect-error actor is required
    log.info({ action: "a.b", message: "x" })
    expectTypeOf(log.info).parameter(0).toEqualTypeOf<LogCall>()
  })

  it("R-9: the type of data steers callers to ids and numbers", () => {
    const { createLogger } = setup()
    const log = createLogger("a.b")
    log.info({ ...call, data: { walletId: "w1", amount: 1, paid: true } })
    // @ts-expect-error a name must not be logged
    log.info({ ...call, data: { name: "Jane" } })
    // @ts-expect-error an email must not be logged
    log.info({ ...call, data: { email: "a@b.co" } })
    // @ts-expect-error functions are not loggable values
    log.info({ ...call, data: { run: () => 1 } })
  })

  describe("audit findings", () => {
    it("M-3: actor ids are scrubbed and extra actor properties are dropped", () => {
      const { createLogger, entries } = setup()
      createLogger("a.b").info({
        ...call,
        actor: {
          type: "user",
          id: "maria@example.com",
          email: "x@y.co",
        } as never,
      })
      expect(entries()[0].actor).toEqual({ type: "user", id: "[redacted]" })
    })

    it("M-4: a logger never throws, even for hostile input", () => {
      const { createLogger, lines } = setup()
      const log = createLogger("a.b")
      const hostile = {
        get boom(): string {
          throw new Error("getter")
        },
      }
      const badMessage = {
        toString() {
          throw new Error("toString")
        },
      }
      expect(() => log.info({ ...call, data: hostile as never })).not.toThrow()
      expect(() =>
        log.info({ ...call, message: badMessage as never })
      ).not.toThrow()
      expect(lines.length).toBeGreaterThan(0)
      expect(lines.join("")).not.toContain("getter")
    })
  })

  it("R-9: a call with null or undefined never throws", () => {
    const { createLogger } = setup()
    const log = createLogger("x")
    expect(() => log.info(null as unknown as LogCall)).not.toThrow()
    expect(() => log.info(undefined as unknown as LogCall)).not.toThrow()
  })

  it("R-9: action is scrubbed", () => {
    const { createLogger, entries } = setup()
    createLogger("x").info({ ...call, action: "mail a@b.co 4111111111111111" })
    expect(String(entries()[0].action)).not.toMatch(/a@b\.co|4111111111111111/)
  })
})
