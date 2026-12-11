import { ROOT_CONTEXT, trace, TraceFlags } from "@opentelemetry/api"
import { describe, expect, it } from "vitest"
import { activeTraceIds } from "./trace"

describe("activeTraceIds", () => {
  it("R-8: returns the ids of the active span", () => {
    const span = trace.wrapSpanContext({
      traceId: "0af7651916cd43dd8448eb211c80319c",
      spanId: "b7ad6b7169203331",
      traceFlags: TraceFlags.SAMPLED,
    })
    const ctx = trace.setSpan(ROOT_CONTEXT, span)
    expect(activeTraceIds(ctx)).toEqual({
      traceId: "0af7651916cd43dd8448eb211c80319c",
      spanId: "b7ad6b7169203331",
    })
  })

  it("R-8: returns null ids outside a span", () => {
    expect(activeTraceIds(ROOT_CONTEXT)).toEqual({
      traceId: null,
      spanId: null,
    })
  })

  it("R-8: ignores an invalid span context", () => {
    const span = trace.wrapSpanContext({
      traceId: "00000000000000000000000000000000",
      spanId: "0000000000000000",
      traceFlags: TraceFlags.NONE,
    })
    expect(activeTraceIds(trace.setSpan(ROOT_CONTEXT, span))).toEqual({
      traceId: null,
      spanId: null,
    })
  })
})
