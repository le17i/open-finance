import "server-only"
import { err, ok, type Result } from "@/lib/result"
import { type CookieSource, getSession } from "@/server/auth"
import {
  createLogger,
  incrementCounter,
  withSpan,
} from "@/server/observability"
import {
  authorizationIdSchema,
  callbackQuerySchema,
  consentDecisionSchema,
} from "./schemas"

/** What `completeSignIn` needs: the request's Supabase client (built by the entry point). */
export type SignInDeps = {
  supabase: {
    auth: Pick<CookieSource["supabase"]["auth"], "exchangeCodeForSession">
  }
}

/** Where the callback sends the user once the session exists. */
export type SignInOutcome = { next: string }

const HOME = "/"
const log = createLogger("authentication.service")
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

/**
 * Reads the pending OAuth request for the signed-in user. The first user to open
 * a request binds it to themselves (accepted risk, ADR-0001 section 5).
 *
 * @param deps - The request's Supabase client.
 * @param authorizationId - The raw `authorization_id` (untrusted).
 * @returns The client name, redirect URI and scopes; never the email, user id or client id.
 */
export async function getConsentRequest(
  deps: ConsentDeps,
  authorizationId: unknown
): Promise<Result<ConsentRequest>> {
  const id = authorizationIdSchema.safeParse(authorizationId)
  if (!id.success) return err("invalid_input", INVALID_ID)
  const session = await getSession(deps)
  if (!session.ok) return session

  const { data, error } = await callAuth(() =>
    deps.supabase.auth.oauth.getAuthorizationDetails(id.data)
  )
  // `data` can also be a redirect-only answer (already consented): not pending for us.
  if (error || !data || !("client" in data)) return mapAuthError(error)
  return ok({
    clientName: data.client.name,
    redirectUri: data.redirect_uri,
    scopes: data.scope.split(" ").filter(Boolean),
  })
}

/**
 * Approves or denies the signed-in user's pending OAuth request.
 *
 * @param deps - The request's Supabase client.
 * @param authorizationId - The raw `authorization_id` (untrusted).
 * @param decision - The raw decision, `approve` or `deny` (untrusted).
 * @returns The URL the client must be sent to; the screen navigates, nothing redirects here.
 */
export async function decideConsent(
  deps: ConsentDeps,
  authorizationId: unknown,
  decision: unknown
): Promise<Result<{ redirectUrl: string }>> {
  const id = authorizationIdSchema.safeParse(authorizationId)
  const choice = consentDecisionSchema.safeParse(decision)
  if (!id.success || !choice.success) return err("invalid_input", INVALID_ID)
  const session = await getSession(deps)
  if (!session.ok) return session

  const oauth = deps.supabase.auth.oauth
  const picked = choice.data
  return withSpan("oauth.consent", { decision: picked }, async () => {
    // Auth only lets a user decide a request bound to them, and the details call
    // is what binds it: do it here too so a decision never depends on a prior read.
    const bound = await callAuth(() => oauth.getAuthorizationDetails(id.data))
    if (bound.error) return mapAuthError(bound.error)
    const options = { skipBrowserRedirect: true }
    const { data, error } = await callAuth(() =>
      picked === "approve"
        ? oauth.approveAuthorization(id.data, options)
        : oauth.denyAuthorization(id.data, options)
    )
    if (error || !data) return mapAuthError(error)
    // Only the client id is kept from the details: the name and redirect URI stay out.
    const clientId =
      bound.data && "client" in bound.data ? bound.data.client.id : undefined
    log.info({
      action: "oauth.consent.decided",
      actor: { type: "user", id: session.data.userId },
      message: "OAuth consent decided.",
      data: { decision: picked, clientId },
    })
    incrementCounter("oauth_consent_total", { decision: picked })
    return ok({ redirectUrl: data.redirect_url })
  })
}

/**
 * Maps an Auth error to a stable code; the user's details never travel out.
 *
 * @param error - The Auth error, if any.
 * @returns `not_found`, `no_longer_pending` or `auth_unavailable`.
 */
function mapAuthError(error: AuthFailure | null | undefined): Result<never> {
  if (error?.status === 404 && error.code === "oauth_authorization_not_found") {
    return err("not_found", "This authorization request was not found.")
  }
  if (error?.code === "validation_failed") {
    return err(
      "no_longer_pending",
      "This request was already decided or expired."
    )
  }
  return err("auth_unavailable", "Authorization is not available right now.")
}

/**
 * Runs an Auth call; a thrown network failure is the same answer as an Auth error.
 *
 * @param call - The Auth call.
 * @returns The call's `data` and `error`.
 */
async function callAuth<T>(
  call: () => Promise<{ data: T | null; error: AuthFailure | null }>
): Promise<{ data: T | null; error: AuthFailure | null }> {
  try {
    return await call()
  } catch {
    return { data: null, error: {} }
  }
}

const INVALID_ID = "The authorization request is not valid."

/** What the consent functions need: the request's Supabase client. */
export type ConsentDeps = CookieSource

/** What the consent screen shows. */
export type ConsentRequest = {
  clientName: string
  redirectUri: string
  scopes: string[]
}

type AuthFailure = { status?: number; code?: string }
