import { createServerClient } from "@supabase/ssr"
import { stack } from "./supabase-env"
import type { TestSession } from "./users"

/** A cookie as the Next.js cookie store exposes it. */
export type Cookie = { name: string; value: string }

const BASE64_PREFIX = "base64-"

/**
 * Builds a Supabase server client (the same package and options the app uses)
 * that reads the given request cookies and discards what it would write.
 */
export function clientWithCookies(cookies: Cookie[]) {
  const { apiUrl, publishableKey } = stack()
  return createServerClient(apiUrl, publishableKey, {
    cookies: { getAll: () => cookies, setAll: () => {} },
  })
}

/** The cookies a browser would send after signing in with this session. */
export async function cookiesFor(session: TestSession): Promise<Cookie[]> {
  const { apiUrl, publishableKey } = stack()
  const jar = new Map<string, string>()
  const writer = createServerClient(apiUrl, publishableKey, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (toSet) => {
        for (const c of toSet) jar.set(c.name, c.value)
      },
    },
  })
  await writer.auth.setSession({
    access_token: session.accessToken,
    refresh_token: session.refreshToken,
  })
  // The library writes the cookies from an auth state listener; let it run.
  await new Promise((r) => setTimeout(r, 50))
  const cookies = [...jar].map(([name, value]) => ({ name, value }))
  if (cookies.length === 0) throw new Error("no auth cookie was written")
  return cookies
}

type StoredSession = Record<string, unknown> & {
  access_token: string
  refresh_token: string
}

/** Rewrites the stored session inside the auth cookie(s), keeping the cookie format. */
export function mapStoredSession(
  cookies: Cookie[],
  fn: (s: StoredSession) => StoredSession
): Cookie[] {
  const base = cookies[0].name.replace(/\.\d+$/, "")
  const joined = cookies
    .filter((c) => c.name === base || c.name.startsWith(`${base}.`))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    .map((c) => c.value)
    .join("")
  if (!joined.startsWith(BASE64_PREFIX))
    throw new Error("unexpected auth cookie encoding")
  const json = Buffer.from(
    joined.slice(BASE64_PREFIX.length),
    "base64url"
  ).toString("utf8")
  const next = fn(JSON.parse(json) as StoredSession)
  const value =
    BASE64_PREFIX + Buffer.from(JSON.stringify(next)).toString("base64url")
  return [{ name: base, value }]
}

/** Replaces the signature of a JWT with another valid-looking one. */
export function withAlteredSignature(jwt: string): string {
  const [h, p, s] = jwt.split(".")
  const flipped = (s[0] === "A" ? "B" : "A") + s.slice(1)
  return [h, p, flipped].join(".")
}

/** Re-encodes the JWT payload with changed claims, keeping the original signature. */
export function withAlteredPayload(
  jwt: string,
  claims: Record<string, unknown>
): string {
  const [h, p, s] = jwt.split(".")
  const payload = {
    ...JSON.parse(Buffer.from(p, "base64url").toString()),
    ...claims,
  }
  const np = Buffer.from(JSON.stringify(payload)).toString("base64url")
  return [h, np, s].join(".")
}

/** A token signed with a key the Auth server does not know (HS256), for the given claims. */
export async function forgeJwt(
  claims: Record<string, unknown>
): Promise<string> {
  const { createHmac } = await import("node:crypto")
  const enc = (o: unknown) =>
    Buffer.from(JSON.stringify(o)).toString("base64url")
  const head = enc({ alg: "HS256", typ: "JWT" })
  const body = enc(claims)
  const sig = createHmac("sha256", "not-the-project-secret")
    .update(`${head}.${body}`)
    .digest("base64url")
  return `${head}.${body}.${sig}`
}
