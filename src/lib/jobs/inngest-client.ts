import "server-only"
import { Inngest } from "inngest"
import { type JobsClient } from "./layer"

/**
 * Creates the provider client over Inngest, the only place outside job code that imports its SDK.
 *
 * @param eventKey - The Inngest event key; optional with the local dev server.
 * @returns A client that throws when Inngest refuses the event.
 */
export function createInngestClient(eventKey: string | undefined): JobsClient {
  const inngest = new Inngest({ id: "open-finance", eventKey })
  return {
    async send(event) {
      await inngest.send({
        name: event.name,
        data: event.data as Record<string, unknown>,
      })
    },
  }
}
