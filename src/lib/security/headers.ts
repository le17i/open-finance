export type SecurityHeader = { key: string; value: string }

const ONE_YEAR_SECONDS = 31_536_000

/**
 * Reads the Supabase origin the browser client talks to.
 *
 * @returns The origin (and its websocket twin for Realtime), or an empty list when the variable is missing or invalid.
 */
function supabaseOrigins(): string[] {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!raw) return []
  try {
    const url = new URL(raw)
    const ws = url.protocol === "https:" ? "wss:" : "ws:"
    return [url.origin, `${ws}//${url.host}`]
  } catch {
    return []
  }
}

/**
 * Builds the Content-Security-Policy value.
 *
 * Choices:
 * - `script-src` keeps `'unsafe-inline'` because Next injects inline bootstrap scripts and no
 *   per-request nonce exists yet (a nonce-based policy through the proxy is a later change).
 *   `'unsafe-eval'` is allowed only in development, where React needs it for debugging.
 * - `style-src` keeps `'unsafe-inline'` for the inline styles Next and Tailwind emit.
 * - `connect-src` adds the Supabase origin because the browser client calls it directly.
 * - `frame-ancestors 'none'` blocks clickjacking of the OAuth consent screen.
 *
 * @param production - Whether the app runs in production.
 * @returns The policy as a single header value.
 */
function contentSecurityPolicy(production: boolean): string {
  const scriptSrc = ["'self'", "'unsafe-inline'"]
  if (!production) scriptSrc.push("'unsafe-eval'")
  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src ${["'self'", ...supabaseOrigins()].join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ]
  return directives.join("; ")
}

/**
 * Builds the security response headers sent on every route.
 *
 * Must stay free of `server-only`: `next.config.ts` loads this file.
 *
 * @param env - `production` turns on HSTS and forbids `unsafe-eval`.
 * @returns Header key/value pairs for `next.config.ts` `headers()`.
 */
export function securityHeaders(env: {
  production: boolean
}): SecurityHeader[] {
  const headers: SecurityHeader[] = [
    {
      key: "Content-Security-Policy",
      value: contentSecurityPolicy(env.production),
    },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  ]
  // HSTS on plain-http localhost would only confuse development.
  if (env.production) {
    headers.push({
      key: "Strict-Transport-Security",
      value: `max-age=${ONE_YEAR_SECONDS}; includeSubDomains`,
    })
  }
  return headers
}
