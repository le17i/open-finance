import "server-only"
import { type JobEvent, type JobsClient } from "./layer"

/**
 * Creates a provider client that records events instead of sending them, for tests.
 *
 * @returns The client and the events it received, in order.
 */
export function createFakeJobsClient(): {
  client: JobsClient
  sent: JobEvent[]
} {
  throw new Error("not implemented")
}
