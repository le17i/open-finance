export type SecurityHeader = { key: string; value: string }

/**
 * Builds the security response headers sent on every route.
 *
 * @param env - `production` turns on HSTS and forbids `unsafe-eval`.
 * @returns Header key/value pairs for `next.config.ts` `headers()`.
 */
export function securityHeaders(env: {
  production: boolean
}): SecurityHeader[] {
  void env
  throw new Error("not implemented")
}
