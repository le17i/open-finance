import "server-only"
import { createClient } from "@supabase/supabase-js"
import { env } from "@/server/env"

/**
 * Creates a Supabase client that keeps no session, so each token passed to it
 * is checked on its own (bearer tokens of MCP clients).
 *
 * @returns A cookieless client that neither persists nor refreshes sessions.
 */
export function createSupabaseStatelessClient() {
  return createClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } }
  )
}
