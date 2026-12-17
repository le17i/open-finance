import "server-only"
import { err, ok, type Result } from "@/lib/result"
import type { createSupabaseServerClient } from "@/lib/supabase/server"
import { createSupabaseStatelessClient } from "@/lib/supabase/stateless"
import { withUserDb, type UserTx } from "@/server/db/with-user-db"
import {
  createLogger,
  incrementCounter,
  withSpan,
} from "@/server/observability"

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
const log = createLogger("auth.session")

/** The user fields both sources read from Auth. */
type AuthUser = NonNullable<
  Awaited<
    ReturnType<CookieSource["supabase"]["auth"]["getUser"]>
  >["data"]["user"]
>

/**
 * Reads the `client_id` claim of a JWT the Auth server already verified.
 *
 * @param jwt - An access token that `getUser` accepted.
 * @returns The OAuth client id, or undefined for a web session token.
 */
function clientIdOf(jwt: string): string | undefined {
  try {
    const payload: unknown = JSON.parse(
      Buffer.from(jwt.split(".")[1] ?? "", "base64url").toString()
    )
    const clientId = (payload as { client_id?: unknown } | null)?.client_id
    return typeof clientId === "string" && clientId !== ""
      ? clientId
      : undefined
  } catch {
    return undefined
  }
}

function toSession(user: AuthUser, clientId?: string): AuthSession {
  const fullName: unknown = user.user_metadata?.full_name
  const userId = user.id
  return {
    userId,
    displayName:
      typeof fullName === "string" && fullName !== "" ? fullName : undefined,
    clientId,
    db: (fn) => withUserDb({ sub: userId, role: "authenticated" }, fn),
  }
}

async function fromBearer(token: string): Promise<Result<AuthSession>> {
  if (token === "") return err("unauthenticated", UNAUTHENTICATED)
  // Live check with Auth (honors sign-out and revoked grants), then the claim.
  const { data, error } =
    await createSupabaseStatelessClient().auth.getUser(token)
  const user = data?.user
  if (error || !user) return err("unauthenticated", UNAUTHENTICATED)
  const clientId = clientIdOf(token)
  // A web session token has no client_id and is not valid on MCP (T-18).
  if (!clientId) return err("unauthenticated", UNAUTHENTICATED)
  return ok(toSession(user, clientId))
}

async function fromCookies(
  supabase: CookieSource["supabase"]
): Promise<Result<AuthSession>> {
  const { data, error } = await supabase.auth.getUser()
  const user = data?.user
  if (error || !user) return err("unauthenticated", UNAUTHENTICATED)
  // getUser() verified the token with Auth; getSession() only reads that already
  // verified token from the client (audit F-14), it is not trusted by itself.
  // The token Auth just verified; an OAuth client token is not a web session (T-18).
  const { data: current } = await supabase.auth.getSession()
  const token = current.session?.access_token
  if (!token || clientIdOf(token))
    return err("unauthenticated", UNAUTHENTICATED)
  return ok(toSession(user))
}

/**
 * Resolves the caller from the request's credentials. The user is verified
 * with the Auth server (`getUser`), never read from the cookie or token alone.
 * A rejection is logged and counted (`auth.ctx.rejected`) without the token or the error text.
 *
 * @param source - The request's Supabase client (web) or the bearer token (MCP).
 * @returns The verified session, or `unauthenticated`. It never throws.
 */
export async function getSession(
  source: SessionSource
): Promise<Result<AuthSession>> {
  const channel = "bearerToken" in source ? "mcp" : "web"
  return withSpan("auth.get_ctx", { channel }, async (span) => {
    const result = await resolveSession(source)
    if (!result.ok) {
      span.setAttributes({ code: result.error.code })
      log.warn({
        action: "auth.ctx.rejected",
        actor: { type: "system" },
        message: "Request rejected: no valid session.",
        data: { code: result.error.code, channel },
      })
      incrementCounter("auth_ctx_rejected_total", {
        code: result.error.code,
        channel,
      })
    }
    return result
  })
}

async function resolveSession(
  source: SessionSource
): Promise<Result<AuthSession>> {
  try {
    return "bearerToken" in source
      ? await fromBearer(source.bearerToken)
      : await fromCookies(source.supabase)
  } catch {
    // Any failure (network, malformed cookie or token) is the same answer to the caller.
    return err("unauthenticated", UNAUTHENTICATED)
  }
}
