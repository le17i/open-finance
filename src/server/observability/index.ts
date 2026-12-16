import "server-only"
import { env } from "@/server/env"
import { buildLoggerFactory } from "./logger"
import { type Logger } from "./logger"
import { LOG_LEVELS } from "./schema"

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

function loggerFor(context: string): Logger {
  factory ??= buildLoggerFactory({
    level: env.LOG_LEVEL ?? "info",
    service: env.SERVICE_NAME ?? "open-finance-web",
    destination: { write: (line) => process.stdout.write(line) },
  })
  return factory(context)
}

/**
 * Creates the logger of a module. Lines are JSON on stdout (docs/ARCHITECTURE.md, section 8).
 * The environment is read on the first log call, so a module may create its logger at import time.
 *
 * @param context - Where the logs come from, `<feature>.<layer>`, for example `transactions.service`.
 * @returns A logger with one method per level.
 */
export function createLogger(context: string): Logger {
  let bound: Logger | undefined
  const logger = {} as Logger
  for (const level of LOG_LEVELS) {
    logger[level] = (call) => {
      try {
        bound ??= loggerFor(context)
      } catch {
        return // A logger never throws, even when the environment is invalid.
      }
      bound[level](call)
    }
  }
  return logger
}
