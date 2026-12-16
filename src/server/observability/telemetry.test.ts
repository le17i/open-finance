import { afterEach, describe, expect, it, vi } from "vitest"
import { metrics, trace, SpanStatusCode } from "@opentelemetry/api"
import { incrementCounter, recordDuration, withSpan } from "./telemetry"

type FakeSpan = {
  name: string
  attributes: Record<string, unknown>
  status?: { code: number; message?: string }
  ended: boolean
  recorded: unknown[]
}

function installTracer() {
  const spans: FakeSpan[] = []
  const tracer = {
    startActiveSpan: (
      name: string,
      options: { attributes?: Record<string, unknown> },
      fn: (span: unknown) => unknown
    ) => {
      const span: FakeSpan = {
        name,
        attributes: { ...options.attributes },
        ended: false,
        recorded: [],
      }
      spans.push(span)
      return fn({
        setAttributes: (a: Record<string, unknown>) =>
          Object.assign(span.attributes, a),
        setStatus: (s: FakeSpan["status"]) => (span.status = s),
        recordException: (e: unknown) => span.recorded.push(e),
        end: () => (span.ended = true),
      })
    },
  }
  vi.spyOn(trace, "getTracer").mockReturnValue(tracer as never)
  return spans
}

afterEach(() => vi.restoreAllMocks())

describe("withSpan", () => {
  it("runs the work, adds attributes and ends the span", async () => {
    const spans = installTracer()
    const result = await withSpan("a.b", { x: 1 }, async (span) => {
      span.setAttributes({ outcome: "ok" })
      return 42
    })
    expect(result).toBe(42)
    expect(spans).toMatchObject([
      { name: "a.b", attributes: { x: 1, outcome: "ok" }, ended: true },
    ])
  })

  it("marks the span failed, rethrows, and never records the error text", async () => {
    const spans = installTracer()
    await expect(
      withSpan("a.b", {}, () => {
        throw new Error("jane.doe@example.com")
      })
    ).rejects.toThrow("jane.doe@example.com")
    expect(spans[0].status).toEqual({ code: SpanStatusCode.ERROR })
    expect(spans[0].recorded).toEqual([])
    expect(spans[0].ended).toBe(true)
  })

  it("works without an SDK (no-op tracer)", async () => {
    await expect(withSpan("a.b", {}, () => "done")).resolves.toBe("done")
  })
})

describe("metrics", () => {
  it("adds to a counter and records a duration with their attributes", () => {
    const add = vi.fn()
    const record = vi.fn()
    vi.spyOn(metrics, "getMeter").mockReturnValue({
      createCounter: () => ({ add }),
      createHistogram: () => ({ record }),
    } as never)
    incrementCounter("unit_test_total", { outcome: "ok" })
    incrementCounter("unit_test_total", undefined, 3)
    recordDuration("unit_test_duration_ms", 12, { outcome: "ok" })
    expect(add).toHaveBeenNthCalledWith(1, 1, { outcome: "ok" })
    expect(add).toHaveBeenNthCalledWith(2, 3, undefined)
    expect(record).toHaveBeenCalledWith(12, { outcome: "ok" })
  })

  it("never throws when the meter fails", () => {
    vi.spyOn(metrics, "getMeter").mockImplementation(() => {
      throw new Error("meter down")
    })
    expect(() => incrementCounter("unit_fail_total")).not.toThrow()
    expect(() => recordDuration("unit_fail_duration_ms", 1)).not.toThrow()
  })
})
