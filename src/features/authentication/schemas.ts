import { z } from "zod"

/**
 * A same-site return path (T-6). It must start with a single `/`; the second
 * character may not be `/`, `\` or their percent-encoded forms, which browsers
 * read as a protocol-relative URL (open redirect).
 */
export const returnPathSchema = z
  .string()
  .regex(/^\/(?![/\\]|%2f|%5c)/i)
  .refine((path) => !/[\u0000-\u001f]/.test(path))

/** Query of `GET /auth/callback`: `code`, `error` and a relative return path `next` (T-6). */
export const callbackQuerySchema = z.object({
  code: z.string().optional(),
  error: z.string().optional(),
  next: returnPathSchema.optional(),
})

/** Parsed callback query. */
export type CallbackQuery = z.infer<typeof callbackQuerySchema>

/**
 * The `authorization_id` of a pending OAuth request (T-19). The local Auth server
 * issues an opaque 32-character alphanumeric id, not a uuid; both shapes are
 * accepted, and anything with a separator, space or path is rejected.
 */
export const authorizationIdSchema = z.union([
  z.string().uuid(),
  z.string().regex(/^[a-z0-9]{16,64}$/i),
])

/** What the user chose on the consent screen (T-19). */
export const consentDecisionSchema = z.enum(["approve", "deny"])

/** `approve` or `deny`. */
export type ConsentDecision = z.infer<typeof consentDecisionSchema>
