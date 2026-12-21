import { NextResponse } from "next/server"
import {
  completeSignIn,
  returnPathSchema,
  takeReturnPath,
} from "@/features/authentication"
import { getNextStep } from "@/features/onboarding"
import { ensureUserSettings } from "@/features/user-settings"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { getSession } from "@/server/auth"
import { env } from "@/server/env"
import {
  createLogger,
  incrementCounter,
  recordDuration,
  withSpan,
  type Actor,
} from "@/server/observability"

const UNAVAILABLE = "/?auth_error=auth_unavailable"
const CANCELLED = "/?auth_error=access_denied"
const log = createLogger("authentication.callback")

type SignInOutcome = "signed_in" | "cancelled" | "provider_error"

/**
 * Completes the Google sign-in and sends the user to the right place.
 * It never creates a workspace and never puts the code in the redirect. It creates the
 * user's settings row when missing (ADR-0003, AC-40).
 * It emits one `authentication.signin.completed` signal; the URL, code and `next` are never captured.
 *
 * @param request - The callback request from Supabase Auth.
 * @returns A redirect on the site's own origin.
 */
export async function GET(request: Request): Promise<Response> {
  const started = performance.now()
  return withSpan("authentication.signin_callback", {}, async (span) => {
    const to = (path: string) =>
      NextResponse.redirect(new URL(path, env.NEXT_PUBLIC_SITE_URL))
    const report = (
      outcome: SignInOutcome,
      hasWorkspace: boolean,
      actor: Actor
    ) => {
      span.setAttributes({ outcome, hasWorkspace })
      log.info({
        action: "authentication.signin.completed",
        actor,
        message: "Sign-in callback handled.",
        data: { outcome, hasWorkspace },
      })
      incrementCounter("auth_signin_total", {
        outcome,
        has_workspace: hasWorkspace,
      })
      recordDuration("auth_signin_duration_ms", performance.now() - started, {
        outcome,
      })
    }

    const query = Object.fromEntries(new URL(request.url).searchParams)
    const supabase = await createSupabaseServerClient()

    // The cookie is read and cleared first, so every path below leaves it cleared.
    const cookiePath = await takeReturnPath()
    const queryNext = returnPathSchema.safeParse(query.next)
    const landing = queryNext.success ? queryNext.data : (cookiePath ?? "/")

    const outcome = await completeSignIn({ supabase }, query)
    if (!outcome.ok) {
      const cancelled = outcome.error.code === "auth_cancelled"
      report(cancelled ? "cancelled" : "provider_error", false, {
        type: "system",
      })
      return to(cancelled ? CANCELLED : UNAVAILABLE)
    }

    const session = await getSession({ supabase })
    if (!session.ok) {
      report("provider_error", false, { type: "system" })
      return to(UNAVAILABLE)
    }

    // Every signed-in user has one settings row (ADR-0003, AC-40); a repeat changes nothing.
    await ensureUserSettings(session.data)

    // A user with no workspace always goes to onboarding; the return path is not used.
    const step = await getNextStep(session.data)
    report("signed_in", step === "done", {
      type: "user",
      id: session.data.userId,
    })
    return to(step === "done" ? landing : "/onboarding")
  })
}
