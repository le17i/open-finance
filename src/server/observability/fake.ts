import "server-only"
import { type Logger, type LogCall } from "./logger"
import { redact, scrubText } from "./redact"
import { LOG_LEVELS, type LogLevel } from "./schema"
import {
  type SpanHandle,
  type TelemetryAttributes,
  type incrementCounter,
  type recordDuration,
  type withSpan,
} from "./telemetry"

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

/** A span captured by the fake: its final attributes and how it ended. */
export type CapturedSpan = {
  name: string
  attributes: TelemetryAttributes
  status: "ok" | "error"
}

/** A counter increment captured by the fake. */
export type CapturedCounter = {
  name: string
  attributes: TelemetryAttributes
  value: number
}

/** A duration captured by the fake. */
export type CapturedDuration = {
  name: string
  durationMs: number
  attributes: TelemetryAttributes
}

/**
 * Creates an in-memory replacement of the whole observability door (logs, spans, metrics),
 * for tests. `module` has the same exports as `@/server/observability` that features use,
 * so a test installs it with `vi.mock("@/server/observability", () => fake.module)`.
 * Everything captured goes through the same redaction as the real logger; span and metric
 * attributes are stored as given so a test can assert that they are allowlisted.
 *
 * @returns The module to install and the captured logs, spans, counters and durations in call order.
 */
export function createFakeObservability() {
  const logs = createFakeLoggerFactory()
  const spans: CapturedSpan[] = []
  const counters: CapturedCounter[] = []
  const durations: CapturedDuration[] = []

  const fakeWithSpan: typeof withSpan = async (name, attributes, fn) => {
    const captured: CapturedSpan = {
      name,
      attributes: { ...attributes },
      status: "ok",
    }
    spans.push(captured)
    const handle: SpanHandle = {
      setAttributes: (more) => Object.assign(captured.attributes, more),
    }
    try {
      return await fn(handle)
    } catch (error) {
      captured.status = "error"
      throw error
    }
  }
  const fakeIncrement: typeof incrementCounter = (name, attributes, value) => {
    counters.push({ name, attributes: { ...attributes }, value: value ?? 1 })
  }
  const fakeDuration: typeof recordDuration = (
    name,
    durationMs,
    attributes
  ) => {
    durations.push({ name, durationMs, attributes: { ...attributes } })
  }

  return {
    module: {
      createLogger: logs.createLogger,
      withSpan: fakeWithSpan,
      incrementCounter: fakeIncrement,
      recordDuration: fakeDuration,
    },
    entries: logs.entries,
    spans,
    counters,
    durations,
    /** Forgets everything captured so far. */
    reset() {
      for (const list of [logs.entries, spans, counters, durations]) {
        list.length = 0
      }
    },
  }
}
