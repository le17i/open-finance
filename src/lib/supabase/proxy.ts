import "server-only"
import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { env } from "@/server/env"

/** Outcome of refreshing the session in the proxy. */
export type ProxySession = {
  user: { id: string } | null
  response: NextResponse
}

/**
 * Refreshes the Supabase session of a request and verifies the user with `getUser()`.
 *
 * @param request - The incoming request.
 * @returns The verified user (or `null`) and the response carrying refreshed cookies.
 */
export async function updateSession(
  request: NextRequest
): Promise<ProxySession> {
  let response = NextResponse.next({ request })
  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(toSet) {
          for (const { name, value } of toSet) request.cookies.set(name, value)
          response = NextResponse.next({ request })
          for (const { name, value, options } of toSet)
            response.cookies.set(name, value, options)
        },
      },
    }
  )
  try {
    const { data, error } = await supabase.auth.getUser()
    const user = error || !data?.user ? null : { id: data.user.id }
    return { user, response }
  } catch {
    return { user: null, response }
  }
}
