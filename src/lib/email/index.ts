import "server-only"
import { env } from "@/server/env"
import { createLogger } from "@/server/observability"
import { createEmailLayer, type EmailLayer } from "./layer"
import { createResendClient } from "./resend"

export { createFakeEmailClient } from "./fake"
export { createEmailLayer } from "./layer"
export type {
  EmailClient,
  EmailLayer,
  EmailMessage,
  EmailTemplate,
  SendMailInput,
} from "./layer"

let layer: EmailLayer | undefined

function defaultLayer(): EmailLayer {
  layer ??= createEmailLayer({
    client: createResendClient(env.RESEND_API_KEY),
    from: env.EMAIL_FROM ?? "",
    createLogger,
  })
  return layer
}

/**
 * Registers the email templates features can send. Call it once at startup.
 *
 * @param templates - Templates by name, each with its Zod props schema.
 */
export function registerEmailTemplates(
  templates: Parameters<EmailLayer["registerTemplates"]>[0]
): void {
  defaultLayer().registerTemplates(templates)
}

/**
 * Sends an email through the default provider (Resend). Never throws for provider errors.
 *
 * @param input - Recipient or recipients, the registered template name and its props.
 * @returns `ok` when the provider accepted the email, otherwise an error code.
 */
export function sendMail(
  input: Parameters<EmailLayer["sendMail"]>[0]
): ReturnType<EmailLayer["sendMail"]> {
  return defaultLayer().sendMail(input)
}
