import { z } from "zod"

/** Query of `GET /auth/callback`: `code`, `error` and a relative return path `next` (T-6). */
export const callbackQuerySchema = z.object({}) // stub: real contract lands with the implementation

/** Parsed callback query. */
export type CallbackQuery = z.infer<typeof callbackQuerySchema>
