import { createBrowserClient } from "@supabase/ssr"
import { z } from "zod"

const publicEnv = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().trim().min(1),
})

/**
 * Creates the Supabase client of the browser.
 *
 * @returns A Supabase client that uses the public URL and anon key only.
 * @throws When a public variable is missing; the message names the variable, never a value.
 */
export function createSupabaseBrowserClient() {
  // Literal reads: Next.js inlines `process.env.NEXT_PUBLIC_*` only when written like this.
  const parsed = publicEnv.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  })
  if (!parsed.success) {
    const names = new Set(parsed.error.issues.map((i) => String(i.path[0])))
    throw new Error(`Invalid public environment: ${[...names].join(", ")}`)
  }
  return createBrowserClient(
    parsed.data.NEXT_PUBLIC_SUPABASE_URL,
    parsed.data.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )
}
