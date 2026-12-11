import "server-only"
import { type Actor, type LogLevel } from "./schema"

/** Values `data` may carry: ids, numbers, booleans and nested plain data. */
export type LogValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | LogValue[]
  | { [key: string]: LogValue }

/** What a caller passes for one log line; `context` comes from the logger. */
export type LogCall = {
  action: string
  actor: Actor
  message: string
  data?: Record<string, LogValue>
}

/** A logger bound to one `context`. */
export type Logger = Record<LogLevel, (call: LogCall) => void>

/** Settings of a logger; tests replace the output and the clock. */
export type LoggerConfig = {
  level: LogLevel
  service: string
  destination: { write(line: string): void }
}

/**
 * Builds a logger factory from explicit settings.
 *
 * @param config - Level, service name and output.
 * @returns A function that creates a logger for a `context`.
 */
export function buildLoggerFactory(
  config: LoggerConfig
): (context: string) => Logger {
  void config
  throw new Error("not implemented")
}
