import { execFileSync } from "node:child_process"

export type SupabaseEnv = {
  apiUrl: string
  dbUrl: string
  anonKey: string
  publishableKey: string
  secretKey: string
  serviceRoleKey: string
}

/** Reads the running local stack once via the Supabase CLI. */
export function readSupabaseEnv(): SupabaseEnv {
  let raw: string
  try {
    raw = execFileSync("pnpm", ["exec", "supabase", "status", "-o", "json"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
  } catch {
    throw new Error(
      "Local Supabase is not running. Start it with `pnpm exec supabase start` before `pnpm test:int`."
    )
  }
  const s = JSON.parse(raw.slice(raw.indexOf("{")))
  return {
    apiUrl: s.API_URL,
    dbUrl: s.DB_URL,
    anonKey: s.ANON_KEY,
    publishableKey: s.PUBLISHABLE_KEY,
    secretKey: s.SECRET_KEY,
    serviceRoleKey: s.SERVICE_ROLE_KEY,
  }
}

/** Vitest globalSetup: exports the stack's values for the env module and the helpers. */
export default function setup(): void {
  const e = readSupabaseEnv()
  process.env.NEXT_PUBLIC_SUPABASE_URL = e.apiUrl
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = e.anonKey
  process.env.DATABASE_URL = e.dbUrl
  process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000"
  process.env.TEST_SUPABASE_PUBLISHABLE_KEY = e.publishableKey
  process.env.TEST_SUPABASE_SECRET_KEY = e.secretKey
}

/** Stack values inside a test worker (set by the globalSetup). */
export function stack() {
  const need = (k: string) => {
    const v = process.env[k]
    if (!v)
      throw new Error(`${k} is not set; run through the integration project`)
    return v
  }
  return {
    apiUrl: need("NEXT_PUBLIC_SUPABASE_URL"),
    dbUrl: need("DATABASE_URL"),
    publishableKey: need("TEST_SUPABASE_PUBLISHABLE_KEY"),
    secretKey: need("TEST_SUPABASE_SECRET_KEY"),
  }
}
