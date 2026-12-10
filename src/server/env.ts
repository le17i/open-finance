import "server-only"

/** Validated environment variables. */
export type Env = {
  NEXT_PUBLIC_SUPABASE_URL: string
  NEXT_PUBLIC_SUPABASE_ANON_KEY: string
  DATABASE_URL: string
  NEXT_PUBLIC_SITE_URL: string
}

/**
 * Validates a set of environment variables against the schema.
 *
 * @param source - Raw variables, usually `process.env`.
 * @returns The typed environment; extra variables are dropped.
 * @throws When a variable is missing or malformed; the message lists variable names, never values.
 */
export function parseEnv(source: Record<string, string | undefined>): Env {
  void source
  throw new Error("not implemented")
}

/** Environment read from `process.env` and validated on first access. */
export const env: Env = new Proxy({} as Env, {
  get() {
    throw new Error("not implemented")
  },
})
