import "server-only"
import { z, type ZodType } from "zod"
import { err, ok, type Result } from "@/lib/result"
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

const MAX_RECIPIENTS = 50
const recipient = z.email()
const inputSchema = z.object({
  to: z.union([recipient, z.array(recipient).min(1).max(MAX_RECIPIENTS)]),
  template: z.string().min(1),
  props: z.unknown(),
})
const ACTOR = { type: "system" } as const

const errorClass = (error: unknown) =>
  error instanceof Error ? error.constructor.name : typeof error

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
  const log = deps.createLogger("lib.email")
  const templates = new Map<string, EmailTemplate>()

  // Logs carry the code and the template name only: never the recipient, subject or body.
  function reject(code: string, message: string): Result<{ sent: true }> {
    log.warn({
      action: "email.send.rejected",
      actor: ACTOR,
      message: "Email rejected before sending",
      data: { code },
    })
    return err(code, message)
  }

  return {
    registerTemplates(toAdd) {
      for (const [name, template] of Object.entries(toAdd)) {
        templates.set(name, template)
      }
    },

    async sendMail(input) {
      if (!deps.from) {
        return reject("email_not_configured", "EMAIL_FROM is not set.")
      }
      const parsed = inputSchema.safeParse(input)
      if (!parsed.success) {
        return reject("email_invalid_input", "Invalid recipient or input.")
      }
      const { to, template: name, props: rawProps } = parsed.data
      const template = templates.get(name)
      if (!template) {
        return reject("email_unknown_template", "Unknown email template.")
      }
      const props = template.props.safeParse(rawProps)
      if (!props.success) {
        return reject("email_invalid_input", "Invalid template props.")
      }

      try {
        const subject = template.subject(props.data as never)
        // A line break in the subject would let a caller inject mail headers.
        if (/[\r\n]/.test(subject)) {
          return reject("email_invalid_input", "Invalid subject.")
        }
        const { html, text } = await template.render(props.data as never)
        await deps.client.send({
          from: deps.from,
          to: Array.isArray(to) ? to : [to],
          subject,
          html,
          ...(text === undefined ? {} : { text }),
        })
      } catch (error) {
        log.error({
          action: "email.send.failed",
          actor: ACTOR,
          message: "Email could not be sent",
          // The class only: provider messages can echo the recipient.
          data: { template: name, errorName: errorClass(error) },
        })
        return err("email_provider_failed", "The email could not be sent.")
      }
      log.info({
        action: "email.send.succeeded",
        actor: ACTOR,
        message: "Email sent",
        data: { template: name },
      })
      return ok({ sent: true })
    },
  }
}
