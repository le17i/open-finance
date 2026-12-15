import { NextResponse } from "next/server"
import { completeSignIn } from "@/features/authentication"
import { getNextStep } from "@/features/onboarding"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { getSession } from "@/server/auth"
import { env } from "@/server/env"

const UNAVAILABLE = "/?auth_error=auth_unavailable"
const CANCELLED = "/?auth_error=access_denied"

/**
 * Completes the Google sign-in and sends the user to the right place.
 * It never creates a workspace and never puts the code in the redirect.
 *
 * @param request - The callback request from Supabase Auth.
 * @returns A redirect on the site's own origin.
 */
export async function GET(request: Request): Promise<Response> {
  const to = (path: string) =>
    NextResponse.redirect(new URL(path, env.NEXT_PUBLIC_SITE_URL))

  const query = Object.fromEntries(new URL(request.url).searchParams)
  const supabase = await createSupabaseServerClient()

  const outcome = await completeSignIn({ supabase }, query)
  if (!outcome.ok) {
    return to(outcome.error.code === "auth_cancelled" ? CANCELLED : UNAVAILABLE)
  }

  const session = await getSession({ supabase })
  if (!session.ok) return to(UNAVAILABLE)

  // A user with no workspace always goes to onboarding; `next` is not used.
  const step = await getNextStep(session.data)
  return to(step === "done" ? outcome.data.next : "/onboarding")
}
