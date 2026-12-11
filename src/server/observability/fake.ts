import "server-only"
import { type Logger, type LogCall } from "./logger"
import { type LogLevel } from "./schema"

/** A log call captured by the fake logger. */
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
  throw new Error("not implemented")
}
