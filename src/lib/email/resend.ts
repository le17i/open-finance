import "server-only"
import { Resend } from "resend"
import { type EmailClient } from "./layer"

/**
 * Creates the provider client over Resend, the only place that imports its SDK.
 *
 * @param apiKey - The Resend API key; without it every send fails with a clear error.
 * @returns A client that throws when Resend refuses the message.
 */
export function createResendClient(apiKey: string | undefined): EmailClient {
  if (!apiKey) {
    return {
      async send() {
        throw new Error("RESEND_API_KEY is not set")
      },
    }
  }
  const resend = new Resend(apiKey)
  return {
    async send(message) {
      const { error } = await resend.emails.send(message)
      if (error) throw new Error(error.name)
    },
  }
}
