import "server-only"
import {
  metrics,
  SpanStatusCode,
  trace,
  type Counter,
  type Histogram,
} from "@opentelemetry/api"

const INSTRUMENTATION_NAME = "open-finance"

/** Values a span or metric attribute may carry. Ids, codes, outcomes and flags only. */
export type TelemetryValue = string | number | boolean

/** Attributes of a span or a metric data point. */
export type TelemetryAttributes = Record<string, TelemetryValue>

/** The span handed to the function run by `withSpan`. */
export type SpanHandle = {
  setAttributes: (attributes: TelemetryAttributes) => void
}

/**
 * Runs `fn` inside an OpenTelemetry span. The span ends when `fn` settles and is marked as
 * failed when it throws; the error is rethrown unchanged and its text is never recorded.
 *
 * @param name - Span name, `<feature>.<operation>`, for example `authentication.signin_callback`.
 * @param attributes - Allowlisted attributes known before the work starts.
 * @param fn - The work; it may add attributes with `span.setAttributes`.
 * @returns What `fn` returns.
 */
export function withSpan<T>(
  name: string,
  attributes: TelemetryAttributes,
  fn: (span: SpanHandle) => Promise<T> | T
): Promise<T> {
  const tracer = trace.getTracer(INSTRUMENTATION_NAME)
  return tracer.startActiveSpan(name, { attributes }, async (span) => {
    const handle: SpanHandle = {
      setAttributes: (more) => {
        try {
          span.setAttributes(more)
        } catch {
          // Instrumentation never changes behavior.
        }
      },
    }
    try {
      return await fn(handle)
    } catch (error) {
      // Status only: the error text and stack may carry personal data.
      span.setStatus({ code: SpanStatusCode.ERROR })
      throw error
    } finally {
      span.end()
    }
  })
}

const counters = new Map<string, Counter>()
const histograms = new Map<string, Histogram>()

function counterOf(name: string): Counter {
  let counter = counters.get(name)
  if (!counter) {
    counter = metrics.getMeter(INSTRUMENTATION_NAME).createCounter(name)
    counters.set(name, counter)
  }
  return counter
}

function histogramOf(name: string): Histogram {
  let histogram = histograms.get(name)
  if (!histogram) {
    histogram = metrics
      .getMeter(INSTRUMENTATION_NAME)
      .createHistogram(name, { unit: "ms" })
    histograms.set(name, histogram)
  }
  return histogram
}

/**
 * Adds to a counter metric (OpenTelemetry metrics).
 *
 * @param name - Metric name in snake_case ending in `_total`.
 * @param attributes - Low-cardinality attributes (outcome, code, channel); never ids or personal data.
 * @param value - Amount to add; defaults to 1.
 */
export function incrementCounter(
  name: string,
  attributes?: TelemetryAttributes,
  value?: number
): void {
  try {
    counterOf(name).add(value ?? 1, attributes)
  } catch {
    // A metric is never worth failing a request.
  }
}

/**
 * Records a duration in a histogram metric.
 *
 * @param name - Metric name in snake_case ending in `_duration_ms`.
 * @param durationMs - Elapsed milliseconds.
 * @param attributes - Low-cardinality attributes.
 */
export function recordDuration(
  name: string,
  durationMs: number,
  attributes?: TelemetryAttributes
): void {
  try {
    histogramOf(name).record(durationMs, attributes)
  } catch {
    // A metric is never worth failing a request.
  }
}
