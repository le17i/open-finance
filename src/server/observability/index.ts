import "server-only"
import { env } from "@/server/env"
import { buildLoggerFactory } from "./logger"
import { type Logger } from "./logger"

export { createFakeLoggerFactory, createFakeObservability } from "./fake"
export type {
  CapturedCounter,
  CapturedDuration,
  CapturedLog,
  CapturedSpan,
} from "./fake"
export type { LogCall, Logger, LogValue } from "./logger"
export { activeTraceIds } from "./trace"
export { incrementCounter, recordDuration, withSpan } from "./telemetry"
export type {
  SpanHandle,
  TelemetryAttributes,
  TelemetryValue,
} from "./telemetry"
export type { Actor, LogEntry, LogLevel } from "./schema"

let factory: ((context: string) => Logger) | undefined

/**
 * Creates the logger of a module. Lines are JSON on stdout (docs/ARCHITECTURE.md, section 8).
 *
 * @param context - Where the logs come from, `<feature>.<layer>`, for example `transactions.service`.
 * @returns A logger with one method per level.
 */
export function createLogger(context: string): Logger {
  factory ??= buildLoggerFactory({
    level: env.LOG_LEVEL ?? "info",
    service: env.SERVICE_NAME ?? "open-finance-web",
    destination: { write: (line) => process.stdout.write(line) },
  })
  return factory(context)
}
