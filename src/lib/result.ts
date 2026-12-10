/** Outcome of a service call: data on success, a stable error code on an expected failure. */
export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string } }

/**
 * Builds a successful result.
 *
 * @param data - The value to return to the caller.
 * @returns A result with `ok: true` and the data.
 */
export function ok<T>(data: T): Result<T> {
  void data
  throw new Error("not implemented")
}

/**
 * Builds a failed result for an expected failure.
 *
 * @param code - Stable error code callers branch on.
 * @param message - Human-readable description, never used for branching.
 * @returns A result with `ok: false` and the error.
 */
export function err<T = never>(code: string, message: string): Result<T> {
  void code
  void message
  throw new Error("not implemented")
}
