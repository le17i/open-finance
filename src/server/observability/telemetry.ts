import "server-only"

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
  void name
  void attributes
  void fn
  throw new Error("not implemented")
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
  void name
  void attributes
  void value
  throw new Error("not implemented")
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
  void name
  void durationMs
  void attributes
  throw new Error("not implemented")
}
