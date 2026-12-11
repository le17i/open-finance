import "server-only"
import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"
import { env } from "@/server/env"

/** The part of the Next.js cookie store the layer needs. */
export type CookieStore = {
  getAll(): { name: string; value: string }[]
  set(name: string, value: string, options?: Record<string, unknown>): void
}

type CookieToSet = {
  name: string
  value: string
  options?: Record<string, unknown>
}

/**
 * Adapts a cookie store to what `@supabase/ssr` expects.
 *
 * @param store - The request's cookie store.
 * @returns A `getAll` and a `setAll` that ignores stores that cannot write.
 */
export function toSupabaseCookies(store: CookieStore) {
  return {
    getAll: () => store.getAll(),
    setAll(toSet: CookieToSet[]) {
      try {
        for (const { name, value, options } of toSet) {
          store.set(name, value, options)
        }
      } catch {
        // A Server Component cannot write cookies; the proxy refreshes the session instead.
      }
    },
  }
}

/**
 * Creates the Supabase client of the current request, bound to its cookies.
 *
 * @returns A Supabase client for Server Components, Server Actions and Route Handlers.
 */
export async function createSupabaseServerClient() {
  const store = await cookies()
  return createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { cookies: toSupabaseCookies(store) }
  )
}
