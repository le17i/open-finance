import "server-only"

/** Replacement for a value that must not reach the logs. */
export const REDACTED = "[redacted]"

/**
 * Removes personal data and secrets from a log payload, keeping ids and numbers.
 *
 * @param value - Any value found in `data`.
 * @returns A copy with sensitive keys and values replaced by `[redacted]`.
 */
export function redact(value: unknown): unknown {
  void value
  throw new Error("not implemented")
}
