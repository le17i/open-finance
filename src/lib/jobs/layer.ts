import "server-only"
import { ZodObject, type ZodType } from "zod"
import { err, ok, type Result } from "@/lib/result"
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

const ACTOR = { type: "system" } as const

const errorClass = (error: unknown) =>
  error instanceof Error ? error.constructor.name : typeof error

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
  const log = deps.createLogger("lib.jobs")
  const events = new Map<string, ZodType>()

  // Logs carry the code and the event name only, never the payload.
  function reject(code: string, message: string): Result<{ sent: true }> {
    log.warn({
      action: "job.send.rejected",
      actor: ACTOR,
      message: "Event rejected before sending",
      data: { code },
    })
    return err(code, message)
  }

  return {
    registerEvents(toAdd) {
      // Every event is scoped to a workspace: fail at startup, before anything is registered.
      for (const [name, schema] of Object.entries(toAdd)) {
        if (
          !(schema instanceof ZodObject) ||
          !("workspaceId" in schema.shape)
        ) {
          throw new Error(`Event "${name}" must be an object with workspaceId`)
        }
      }
      for (const [name, schema] of Object.entries(toAdd)) {
        events.set(name, schema)
      }
    },

    async sendEvent(event) {
      const schema = events.get(event.name)
      if (!schema) return reject("job_unknown_event", "Unknown event.")
      const parsed = schema.safeParse(event.data)
      if (!parsed.success) {
        return reject("job_invalid_payload", "Invalid event payload.")
      }
      try {
        await deps.client.send({ name: event.name, data: parsed.data })
      } catch (error) {
        log.error({
          action: "job.send.failed",
          actor: ACTOR,
          message: "Event could not be sent",
          // The class only: provider messages can echo the payload.
          data: { event: event.name, errorName: errorClass(error) },
        })
        return err("job_send_failed", "The event could not be sent.")
      }
      log.info({
        action: "job.send.succeeded",
        actor: ACTOR,
        message: "Event sent",
        data: { event: event.name },
      })
      return ok({ sent: true })
    },
  }
}
