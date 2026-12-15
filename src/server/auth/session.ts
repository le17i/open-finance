import "server-only"
import { err, ok, type Result } from "@/lib/result"
import type { createSupabaseServerClient } from "@/lib/supabase/server"
import { withUserDb, type UserTx } from "@/server/db/with-user-db"

/** The Supabase client of the current request (built by the entry point): web sessions. */
export type CookieSource = {
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>
}

/** The bearer token of an MCP request, without the `Bearer ` prefix: OAuth client sessions. */
export type BearerSource = { bearerToken: string }

/** Where the caller's credentials come from. */
export type SessionSource = CookieSource | BearerSource

/** A verified caller; `db` runs work under RLS as that user. */
export type AuthSession = {
  userId: string
  displayName?: string
  clientId?: string
  db: <T>(fn: (tx: UserTx) => Promise<T>) => Promise<T>
}

const UNAUTHENTICATED = "Sign in to continue."

/**
 * Resolves the caller from the request's Supabase client. The user is verified
 * with the Auth server (`getUser()`), never read from the cookie contents.
 *
 * @param source - The request's Supabase client.
 * @returns The verified session, or `unauthenticated`. It never throws.
 */
export async function getSession(
  source: SessionSource
): Promise<Result<AuthSession>> {
  if ("bearerToken" in source) throw new Error("not implemented")
  try {
    const { data, error } = await source.supabase.auth.getUser()
    const user = data?.user
    if (error || !user) return err("unauthenticated", UNAUTHENTICATED)
    const fullName: unknown = user.user_metadata?.full_name
    const userId = user.id
    return ok({
      userId,
      displayName:
        typeof fullName === "string" && fullName !== "" ? fullName : undefined,
      db: (fn) => withUserDb({ sub: userId, role: "authenticated" }, fn),
    })
  } catch {
    // Any failure (network, malformed cookie) is the same answer to the caller.
    return err("unauthenticated", UNAUTHENTICATED)
  }
}
