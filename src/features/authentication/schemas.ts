import { z } from "zod"

/**
 * A same-site return path (T-6). It must start with a single `/`; the second
 * character may not be `/`, `\` or their percent-encoded forms, which browsers
 * read as a protocol-relative URL (open redirect).
 */
const returnPathSchema = z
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
