import "server-only"
import { z } from "zod"
import { LOG_LEVELS } from "./observability/schema"

const nonEmpty = z.string().trim().min(1)

/** A string that parses as an absolute URL. */
const url = nonEmpty.refine((v) => URL.canParse(v))

const schema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: url,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: nonEmpty,
  DATABASE_URL: nonEmpty.regex(/^postgres(ql)?:\/\/.+/),
  NEXT_PUBLIC_SITE_URL: url,
  LOG_LEVEL: z.enum(LOG_LEVELS).optional(),
  SERVICE_NAME: nonEmpty.optional(),
  RESEND_API_KEY: nonEmpty.optional(),
  EMAIL_FROM: nonEmpty.optional(),
  INNGEST_EVENT_KEY: nonEmpty.optional(),
  INNGEST_SIGNING_KEY: nonEmpty.optional(),
})

/** Validated environment variables. */
export type Env = z.infer<typeof schema>

/**
 * Validates a set of environment variables against the schema.
 *
 * @param source - Raw variables, usually `process.env`.
 * @returns The typed environment; extra variables are dropped.
 * @throws When a variable is missing or malformed; the message lists variable names, never values.
 */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source)
  if (result.success) return result.data
  // Report names only: Zod messages and inputs could echo secret values.
  const names = new Set(result.error.issues.map((i) => String(i.path[0])))
  throw new Error(`Invalid environment variables: ${[...names].join(", ")}`)
}

let cached: Env | undefined

/** Environment read from `process.env` and validated on first access. */
export const env: Env = new Proxy({} as Env, {
  get(_target, prop) {
    cached ??= parseEnv(process.env)
    return Reflect.get(cached, prop)
  },
})
