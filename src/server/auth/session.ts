import "server-only"
import type { Result } from "@/lib/result"
import type { createSupabaseServerClient } from "@/lib/supabase/server"
import type { UserTx } from "@/server/db/with-user-db"

/** The Supabase client of the current request (built by the entry point). */
export type SessionSource = {
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>
}

/** A verified caller; `db` runs work under RLS as that user. */
export type AuthSession = {
  userId: string
  displayName?: string
  clientId?: string
  db: <T>(fn: (tx: UserTx) => Promise<T>) => Promise<T>
}

/**
 * Stub: implemented in Phase 3 (ADR-0001).
 *
 * @param source - The request's Supabase client.
 * @returns The verified session, or `unauthenticated`.
 */
export async function getSession(
  source: SessionSource
): Promise<Result<AuthSession>> {
  void source
  throw new Error("not implemented")
}
