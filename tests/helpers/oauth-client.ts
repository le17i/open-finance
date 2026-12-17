import { createHash, randomBytes } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { stack } from "./supabase-env"
import { signInTestUser, type TestSession, type TestUser } from "./users"

/**
 * The simulated LLM client (ADR-0001, section 7): it registers itself with the
 * local Auth server, starts the authorization code flow with PKCE, lets a real
 * user consent through Supabase's consent API and exchanges the code for tokens.
 * Only the browser hop is skipped; the Auth server is real.
 */

export const OAUTH_REDIRECT_URI = "http://localhost:9999/callback"

export type RegisteredClient = { clientId: string; redirectUri: string }
export type StartedAuthorization = {
  authorizationId: string
  verifier: string
  client: RegisteredClient
}
export type OAuthTokens = {
  accessToken: string
  refreshToken: string
  clientId: string
}
export type ConsentDecision = "approve" | "deny"

function authUrl(path: string): string {
  return `${stack().apiUrl}/auth/v1${path}`
}

/** A Supabase client signed in as the given session (the consent screen's view). */
export async function clientSignedInAs(session: TestSession) {
  const { apiUrl, publishableKey } = stack()
  const client = createClient(apiUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { error } = await client.auth.setSession({
    access_token: session.accessToken,
    refresh_token: session.refreshToken,
  })
  if (error) throw new Error(`could not sign in the client: ${error.message}`)
  return client
}

/** Dynamic client registration (RFC 7591), as an LLM client does on first connect. */
export async function registerOAuthClient(
  name = "Simulated LLM client"
): Promise<RegisteredClient> {
  const res = await fetch(authUrl("/oauth/clients/register"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: name,
      redirect_uris: [OAUTH_REDIRECT_URI],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
  })
  if (res.status !== 201) throw new Error(`registration failed: ${res.status}`)
  const body = (await res.json()) as { client_id: string }
  return { clientId: body.client_id, redirectUri: OAUTH_REDIRECT_URI }
}

/** Starts the authorization request; the Auth server answers with the consent screen's URL. */
export async function startAuthorization(
  client: RegisteredClient
): Promise<StartedAuthorization> {
  const verifier = randomBytes(32).toString("base64url")
  const challenge = createHash("sha256").update(verifier).digest("base64url")
  const query = new URLSearchParams({
    client_id: client.clientId,
    response_type: "code",
    redirect_uri: client.redirectUri,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state: randomBytes(8).toString("hex"),
    scope: "openid email",
  })
  const res = await fetch(authUrl(`/oauth/authorize?${query}`), {
    redirect: "manual",
  })
  const location = res.headers.get("location")
  if (res.status !== 302 || !location)
    throw new Error(`authorize failed: ${res.status}`)
  const authorizationId = new URL(location).searchParams.get("authorization_id")
  if (!authorizationId) throw new Error("no authorization_id in the redirect")
  return { authorizationId, verifier, client }
}

/**
 * The user decides on the consent screen. Returns the URL the client is sent
 * back to (with `code` on approve, `error` on deny).
 */
export async function decideConsent(
  session: TestSession,
  authorizationId: string,
  decision: ConsentDecision
): Promise<URL> {
  const supabase = await clientSignedInAs(session)
  // The consent screen loads the details first; that also binds the request to this user.
  const details =
    await supabase.auth.oauth.getAuthorizationDetails(authorizationId)
  if (details.error) throw new Error(`details: ${details.error.message}`)
  const { data, error } =
    decision === "approve"
      ? await supabase.auth.oauth.approveAuthorization(authorizationId, {
          skipBrowserRedirect: true,
        })
      : await supabase.auth.oauth.denyAuthorization(authorizationId, {
          skipBrowserRedirect: true,
        })
  if (error || !data) throw new Error(`consent failed: ${error?.message}`)
  return new URL(data.redirect_url)
}

/** Exchanges the authorization code (with the PKCE verifier) for tokens. */
export async function exchangeCode(
  started: StartedAuthorization,
  code: string
): Promise<OAuthTokens> {
  const res = await fetch(authUrl("/oauth/token"), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: started.client.redirectUri,
      client_id: started.client.clientId,
      code_verifier: started.verifier,
    }),
  })
  if (!res.ok) throw new Error(`token exchange failed: ${res.status}`)
  const body = (await res.json()) as {
    access_token: string
    refresh_token: string
  }
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token,
    clientId: started.client.clientId,
  }
}

/**
 * The whole flow for one user: register, authorize, approve, exchange. The
 * result is what an LLM client holds after the user connected it.
 */
export async function connectOAuthClient(
  user: TestUser,
  options: { session?: TestSession; clientName?: string } = {}
): Promise<OAuthTokens & { session: TestSession }> {
  const session = options.session ?? (await signInTestUser(user))
  const client = await registerOAuthClient(options.clientName)
  const started = await startAuthorization(client)
  const redirect = await decideConsent(
    session,
    started.authorizationId,
    "approve"
  )
  const code = redirect.searchParams.get("code")
  if (!code) throw new Error("approval returned no code")
  return { ...(await exchangeCode(started, code)), session }
}

/** The user revokes the client's grant (the account settings screen's action). */
export async function revokeGrant(
  session: TestSession,
  clientId: string
): Promise<void> {
  const supabase = await clientSignedInAs(session)
  const { error } = await supabase.auth.oauth.revokeGrant({ clientId })
  if (error) throw new Error(`revoke failed: ${error.message}`)
}

/**
 * Ends the web session on the Auth server. Confirmed on the local stack: the
 * `local` scope ends only that web session, `global` also ends every OAuth
 * client session of the user.
 */
export async function signOutOnServer(
  session: TestSession,
  scope: "local" | "global" = "local"
): Promise<void> {
  const { publishableKey } = stack()
  const res = await fetch(authUrl(`/logout?scope=${scope}`), {
    method: "POST",
    headers: {
      apikey: publishableKey,
      authorization: `Bearer ${session.accessToken}`,
    },
  })
  if (!res.ok) throw new Error(`sign-out failed: ${res.status}`)
}

/** The decoded payload of a JWT (no verification: for assertions only). */
export function claimsOf(jwt: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString())
}
