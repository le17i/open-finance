import "server-only"

/** The part of the Next.js cookie store the layer needs. */
export type CookieStore = {
  getAll(): { name: string; value: string }[]
  set(name: string, value: string, options?: Record<string, unknown>): void
}

/**
 * Adapts a cookie store to what `@supabase/ssr` expects.
 *
 * @param store - The request's cookie store.
 * @returns A `getAll` and a `setAll` that ignores stores that cannot write.
 */
export function toSupabaseCookies(store: CookieStore): unknown {
  void store
  throw new Error("not implemented")
}

/**
 * Creates the Supabase client of the current request, bound to its cookies.
 *
 * @returns A Supabase client for Server Components, Server Actions and Route Handlers.
 */
export async function createSupabaseServerClient(): Promise<unknown> {
  throw new Error("not implemented")
}
