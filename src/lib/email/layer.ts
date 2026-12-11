import "server-only"
import { type ZodType } from "zod"
import { type Result } from "@/lib/result"
import { type Logger } from "@/server/observability"

/**
 * A template the layer can send: validated props in, subject and body out.
 * `props` is the Zod schema; `subject` and `render` receive its parsed output.
 */
export type EmailTemplate = {
  props: ZodType
  subject: (props: never) => string
  render: (props: never) => Promise<{ html: string; text?: string }>
}

/** What the layer hands to the provider. */
export type EmailMessage = {
  from: string
  to: string[]
  subject: string
  html: string
  text?: string
}

/** The provider side: resolves when the mail is accepted, throws when it is not. */
export type EmailClient = { send(message: EmailMessage): Promise<void> }

/** What a caller passes to send an email. */
export type SendMailInput = {
  to: string | string[]
  template: string
  props: unknown
}

/** The email layer: register templates once, then send by template name. */
export type EmailLayer = {
  registerTemplates(templates: Record<string, EmailTemplate>): void
  sendMail(input: SendMailInput): Promise<Result<{ sent: true }>>
}

/**
 * Creates an email layer over a provider client.
 *
 * @param deps - The provider client, the sender address and the logger factory.
 * @returns The layer with `registerTemplates` and `sendMail`.
 */
export function createEmailLayer(deps: {
  client: EmailClient
  from: string
  createLogger: (context: string) => Logger
}): EmailLayer {
  void deps
  throw new Error("not implemented")
}
