import "server-only"
import { randomBytes } from "node:crypto"

/**
 * Creates a time-ordered UUID (version 7) for a log line.
 *
 * @param now - Timestamp in milliseconds; defaults to the current time.
 * @returns A UUID v7 string: 48 bits of time, then random bits.
 */
export function uuidv7(now: number = Date.now()): string {
  const bytes = randomBytes(16)
  // Big-endian millisecond timestamp in the first 6 bytes.
  let time = now
  for (let i = 5; i >= 0; i--) {
    bytes[i] = time % 256
    time = Math.floor(time / 256)
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x70 // version 7
  bytes[8] = (bytes[8] & 0x3f) | 0x80 // variant 10
  const hex = bytes.toString("hex")
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-")
}
