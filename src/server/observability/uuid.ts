import "server-only"

/**
 * Creates a time-ordered UUID (version 7) for a log line.
 *
 * @param now - Timestamp in milliseconds; defaults to the current time.
 * @returns A UUID v7 string.
 */
export function uuidv7(now: number = Date.now()): string {
  void now
  throw new Error("not implemented")
}
