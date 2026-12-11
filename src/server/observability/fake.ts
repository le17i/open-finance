import "server-only"
import { type Logger, type LogCall } from "./logger"
import { redact, scrubText } from "./redact"
import { LOG_LEVELS, type LogLevel } from "./schema"

/** A log call captured by the fake logger, redacted like the real one. */
export type CapturedLog = LogCall & { level: LogLevel; context: string }

/**
 * Creates a logger factory that records calls instead of writing them, for tests.
 *
 * @returns The factory and the captured entries, in call order.
 */
export function createFakeLoggerFactory(): {
  createLogger: (context: string) => Logger
  entries: CapturedLog[]
} {
  const entries: CapturedLog[] = []
  const createLogger = (context: string): Logger => {
    const logger = {} as Logger
    for (const level of LOG_LEVELS) {
      logger[level] = (call) => {
        entries.push({
          ...call,
          level,
          context,
          message: scrubText(String(call.message ?? "")),
          data: call.data && (redact(call.data) as CapturedLog["data"]),
        })
      }
    }
    return logger
  }
  return { createLogger, entries }
}
