import "server-only"
import type { Result } from "@/lib/result"
import type { SessionSource } from "@/server/auth"

/** What `completeSignIn` needs: the request's Supabase client (built by the entry point). */
export type SignInDeps = {
  supabase: {
    auth: Pick<SessionSource["supabase"]["auth"], "exchangeCodeForSession">
  }
}

/** Where the callback sends the user once the session exists. */
export type SignInOutcome = { next: string }

/**
 * Exchanges the OAuth code for a session and maps failures to stable codes.
 *
 * @param _deps - The request's Supabase client.
 * @param _query - The raw callback query (untrusted).
 * @returns The validated return path, `auth_cancelled` or `auth_unavailable`.
 */
export async function completeSignIn(
  _deps: SignInDeps,
  _query: unknown
): Promise<Result<SignInOutcome>> {
  throw new Error("not implemented")
}
