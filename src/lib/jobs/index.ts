import "server-only"
import { env } from "@/server/env"
import { createLogger } from "@/server/observability"
import { createInngestClient } from "./inngest-client"
import { createJobsLayer, type JobsLayer } from "./layer"

export { createFakeJobsClient } from "./fake"
export { createJobsLayer } from "./layer"
export type { JobEvent, JobsClient, JobsLayer } from "./layer"

let layer: JobsLayer | undefined

function defaultLayer(): JobsLayer {
  layer ??= createJobsLayer({
    client: createInngestClient(env.INNGEST_EVENT_KEY),
    createLogger,
  })
  return layer
}

/**
 * Registers the Zod schemas of the events features can send. Call it once at startup.
 *
 * @param events - Event schemas by event name (`<feature>/<entity>.<past-verb>`).
 */
export function registerEvents(
  events: Parameters<JobsLayer["registerEvents"]>[0]
): void {
  defaultLayer().registerEvents(events)
}

/**
 * Sends an event to the job runner after validating it. Never throws for provider errors.
 *
 * @param event - The registered event name and its payload.
 * @returns `ok` when the runner accepted the event, otherwise an error code.
 */
export function sendEvent(
  event: Parameters<JobsLayer["sendEvent"]>[0]
): ReturnType<JobsLayer["sendEvent"]> {
  return defaultLayer().sendEvent(event)
}
