import "server-only"
import { z } from "zod"

/** Log levels, lowest to highest. */
export const LOG_LEVELS = [
  "trace",
  "debug",
  "info",
  "warn",
  "error",
  "fatal",
] as const

/** Severity of a log line. */
export type LogLevel = (typeof LOG_LEVELS)[number]

/** Who is acting: a user, an MCP client, a job or the system. Ids are opaque. */
export const actorSchema = z.object({
  type: z.enum(["user", "mcp", "job", "system"]),
  id: z.string().min(1).optional(),
})

/** Who is doing the logged action. */
export type Actor = z.infer<typeof actorSchema>

/** One structured log line as written to stdout. */
export const logEntrySchema = z
  .object({
    id: z.string(),
    timestamp: z.string(),
    level: z.enum(LOG_LEVELS),
    context: z.string().min(1),
    action: z.string().min(1),
    actor: actorSchema,
    message: z.string().min(1),
    data: z.record(z.string(), z.unknown()).optional(),
    traceId: z.string().nullable(),
    spanId: z.string().nullable(),
    service: z.string().min(1),
  })
  .strict()

/** One structured log line as written to stdout. */
export type LogEntry = z.infer<typeof logEntrySchema>
