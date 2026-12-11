import "server-only"
import { type ZodType } from "zod"
import { type Result } from "@/lib/result"
import { type Logger } from "@/server/observability"

/** An event as sent to the job runner. */
export type JobEvent = { name: string; data: unknown }

/** The provider side: resolves when the event is accepted, throws when it is not. */
export type JobsClient = { send(event: JobEvent): Promise<void> }

/** The jobs layer: register event schemas once, then send validated events. */
export type JobsLayer = {
  registerEvents(events: Record<string, ZodType>): void
  sendEvent(event: JobEvent): Promise<Result<{ sent: true }>>
}

/**
 * Creates a jobs layer over a provider client.
 *
 * @param deps - The provider client and the logger factory.
 * @returns The layer with `registerEvents` and `sendEvent`.
 */
export function createJobsLayer(deps: {
  client: JobsClient
  createLogger: (context: string) => Logger
}): JobsLayer {
  void deps
  throw new Error("not implemented")
}
