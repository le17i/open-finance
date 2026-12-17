"use server"

import { redirect } from "next/navigation"
import { err, type Result } from "@/lib/result"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { getSession } from "@/server/auth"
import { env } from "@/server/env"
import {
  createLogger,
  incrementCounter,
  withSpan,
} from "@/server/observability"
import {
  decideConsent,
  getConsentRequest,
  type ConsentRequest,
} from "./service"
import { storeReturnPath } from "./return-path"
import { type ConsentDecision } from "./schemas"

const log = createLogger("authentication.actions")

/**
 * Starts Google OAuth with PKCE and redirects to the provider URL. A valid `next`
 * is kept in the short-lived `of-next` cookie (never in the provider URL or logs).
 *
 * @param next - Optional same-site return path; an invalid value is ignored.
 * @returns `auth_unavailable` when Auth cannot start the flow; otherwise it redirects.
 */
export async function signInWithGoogleAction(
  next?: string
): Promise<Result<null>> {
  await storeReturnPath(next)
  const supabase = await createSupabaseServerClient()
  const { data, error } = await withSpan(
    "authentication.signin_start",
    {},
    () =>
      supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${env.NEXT_PUBLIC_SITE_URL}/auth/callback` },
      })
  )
  if (error || !data.url) {
    return err("auth_unavailable", "Sign-in is not available right now.")
  }
  // The redirect URL carries the PKCE challenge and state: it is never logged.
  log.info({
    action: "authentication.signin.started",
    actor: { type: "system" },
    message: "Sign-in with Google started.",
  })
  incrementCounter("auth_signin_started_total")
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
  const { error } = await withSpan("authentication.signout", {}, () =>
    supabase.auth.signOut({ scope: "local" })
  )
  if (error) return err("auth_unavailable", "Could not sign out. Try again.")
  log.info({
    action: "authentication.signout.completed",
    actor: { type: "user", id: session.data.userId },
    message: "User signed out.",
  })
  incrementCounter("auth_signout_total")
  redirect("/")
}

/**
 * Reads the pending OAuth request for the consent screen. Needs only a session.
 *
 * @param authorizationId - The `authorization_id` from the consent URL.
 * @returns The client name, redirect URI and scopes, or `unauthenticated`, `invalid_input`, `not_found`, `auth_unavailable`.
 */
export async function getConsentRequestAction(
  authorizationId: string
): Promise<Result<ConsentRequest>> {
  const supabase = await createSupabaseServerClient()
  return getConsentRequest({ supabase }, authorizationId)
}

/**
 * Approves or denies the pending OAuth request. A POST from the consent screen.
 *
 * @param authorizationId - The `authorization_id` from the consent URL.
 * @param decision - `approve` or `deny`.
 * @returns The URL to send the client to, or `unauthenticated`, `invalid_input`, `not_found`, `no_longer_pending`, `auth_unavailable`.
 */
export async function decideConsentAction(
  authorizationId: string,
  decision: ConsentDecision
): Promise<Result<{ redirectUrl: string }>> {
  const supabase = await createSupabaseServerClient()
  return decideConsent({ supabase }, authorizationId, decision)
}
