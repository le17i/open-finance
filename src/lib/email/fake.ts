import "server-only"
import { type EmailClient, type EmailMessage } from "./layer"

/**
 * Creates a provider client that records messages instead of sending them, for tests.
 *
 * @returns The client and the messages it received, in order.
 */
export function createFakeEmailClient(): {
  client: EmailClient
  sent: EmailMessage[]
} {
  const sent: EmailMessage[] = []
  return {
    sent,
    client: {
      async send(message) {
        sent.push(message)
      },
    },
  }
}
