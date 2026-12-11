import "server-only"
import { type Context } from "@opentelemetry/api"

/** Trace and span ids of the active OpenTelemetry span, or `null` when there is none. */
export type TraceIds = { traceId: string | null; spanId: string | null }

/**
 * Reads the ids of the active span so log lines can be joined with traces.
 *
 * @param ctx - OpenTelemetry context to read; defaults to the active one.
 * @returns The trace and span ids, both `null` outside a span.
 */
export function activeTraceIds(ctx?: Context): TraceIds {
  void ctx
  throw new Error("not implemented")
}
