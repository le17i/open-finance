"use server"

import { redirect } from "next/navigation"
import { err, type Result } from "@/lib/result"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { getSession } from "@/server/auth"
import { env } from "@/server/env"

/**
 * Starts Google OAuth with PKCE and redirects to the provider URL. Takes no input.
 *
 * @returns `auth_unavailable` when Auth cannot start the flow; otherwise it redirects.
 */
export async function signInWithGoogleAction(): Promise<Result<null>> {
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${env.NEXT_PUBLIC_SITE_URL}/auth/callback` },
  })
  if (error || !data.url) {
    return err("auth_unavailable", "Sign-in is not available right now.")
  }
  redirect(data.url)
}

/**
 * Ends this session only (scope local), then redirects to `/`. Needs only a session.
 *
 * @returns `unauthenticated` without a valid session, `auth_unavailable` if Auth fails; otherwise it redirects.
 */
export async function signOutAction(): Promise<Result<null>> {
  const supabase = await createSupabaseServerClient()
  const session = await getSession({ supabase })
  if (!session.ok) return session
  const { error } = await supabase.auth.signOut({ scope: "local" })
  if (error) return err("auth_unavailable", "Could not sign out. Try again.")
  redirect("/")
}
