import "server-only"
import pino from "pino"
import { redact, scrubText, type SENSITIVE_KEYS } from "./redact"
import { LOG_LEVELS, type Actor, type LogLevel } from "./schema"
import { activeTraceIds } from "./trace"
import { uuidv7 } from "./uuid"

/** Values `data` may carry: ids, numbers, booleans and nested plain data. */
export type LogValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | LogValue[]
  | { [key: string]: LogValue }

/** Keys that must not appear in `data`: a call that uses one fails the type check. */
type ForbiddenKeys = { [K in (typeof SENSITIVE_KEYS)[number]]?: never }

/** What a caller passes for one log line; `context` comes from the logger. */
export type LogCall = {
  action: string
  actor: Actor
  message: string
  /** Ids and values tied to them; never personal data (see `redact`). */
  data?: Record<string, LogValue> & ForbiddenKeys
}

/** A logger bound to one `context`. */
export type Logger = Record<LogLevel, (call: LogCall) => void>

/** Settings of a logger; tests replace the output. */
export type LoggerConfig = {
  level: LogLevel
  service: string
  destination: { write(line: string): void }
}

// Keeps only `type` and a scrubbed `id`: an actor id could be an email by mistake.
function safeActor(actor: Actor): Actor {
  return actor.id === undefined
    ? { type: actor.type }
    : { type: actor.type, id: scrubText(String(actor.id)) }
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
  const root = pino(
    {
      level: config.level,
      base: null,
      messageKey: "message",
      timestamp: () => `,"timestamp":"${new Date().toISOString()}"`,
      formatters: { level: (label) => ({ level: label }) },
      // Filled per line: the caller cannot forge these.
      mixin: () => ({
        id: uuidv7(),
        service: config.service,
        ...activeTraceIds(),
      }),
    },
    config.destination
  )

  return (context) => {
    const bound = root.child({ context })
    const logger = {} as Logger
    for (const level of LOG_LEVELS) {
      logger[level] = (call) => {
        // A logger never throws, even when a caller bypasses the types.
        try {
          const { action, actor, message, data } = call
          const fields: Record<string, unknown> = {
            action: scrubText(String(action ?? "")),
            actor: safeActor(actor),
          }
          if (data !== undefined) fields.data = redact(data)
          bound[level](fields, scrubText(String(message ?? "")))
        } catch {
          try {
            bound.error(
              { action: "log.failed", actor: { type: "system" } },
              "A log call failed and was dropped"
            )
          } catch {
            // Nothing more to do: dropping a log line must not break the caller.
          }
        }
      }
    }
    return logger
  }
}
