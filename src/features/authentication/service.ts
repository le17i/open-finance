import "server-only"
import { err, ok, type Result } from "@/lib/result"
import type { SessionSource } from "@/server/auth"
import { callbackQuerySchema } from "./schemas"

/** What `completeSignIn` needs: the request's Supabase client (built by the entry point). */
export type SignInDeps = {
  supabase: {
    auth: Pick<SessionSource["supabase"]["auth"], "exchangeCodeForSession">
  }
}

/** Where the callback sends the user once the session exists. */
export type SignInOutcome = { next: string }

const HOME = "/"
const UNAVAILABLE = "Sign-in is not available right now. Try again."

/**
 * Exchanges the OAuth code for a session and maps failures to stable codes.
 *
 * @param deps - The request's Supabase client.
 * @param query - The raw callback query (untrusted).
 * @returns The validated return path, `auth_cancelled` or `auth_unavailable`.
 */
export async function completeSignIn(
  deps: SignInDeps,
  query: unknown
): Promise<Result<SignInOutcome>> {
  // An invalid `next` never fails the sign-in: it falls back to `/`.
  const full = callbackQuerySchema.safeParse(query)
  const parsed = full.success
    ? full
    : callbackQuerySchema.omit({ next: true }).safeParse(query)
  if (!parsed.success) return err("auth_unavailable", UNAVAILABLE)

  const { code, error } = parsed.data
  const next = (full.success && full.data.next) || HOME
  if (error !== undefined) {
    return err("auth_cancelled", "Sign-in was cancelled.")
  }
  if (!code) return err("auth_unavailable", UNAVAILABLE)

  try {
    const { error: exchangeError } =
      await deps.supabase.auth.exchangeCodeForSession(code)
    if (exchangeError) return err("auth_unavailable", UNAVAILABLE)
  } catch {
    // Network failure: same answer, and the code is never echoed.
    return err("auth_unavailable", UNAVAILABLE)
  }
  return ok({ next })
}
