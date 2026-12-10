import { randomUUID } from "node:crypto"
import { stack } from "./supabase-env"

export type TestUser = { id: string; email: string }
export type TestSession = {
  accessToken: string
  refreshToken: string
  user: TestUser
}

async function call(path: string, key: string, body: unknown) {
  const { apiUrl } = stack()
  const res = await fetch(`${apiUrl}/auth/v1${path}`, {
    method: "POST",
    headers: {
      apikey: key,
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  })
  const json = await res.json()
  if (!res.ok) throw new Error(`Auth ${path} failed with ${res.status}`)
  return json
}

/** Creates a confirmed user through the Auth admin API with a unique email. */
export async function createTestUser(
  opts: { displayName?: string } = {}
): Promise<TestUser> {
  const email = `qa-${randomUUID()}@example.test`
  const u = await call("/admin/users", stack().secretKey, {
    email,
    email_confirm: true,
    user_metadata: opts.displayName ? { full_name: opts.displayName } : {},
  })
  return { id: u.id, email }
}

/**
 * Mints a real session without enabling any sign-in provider: the admin API
 * generates a magic-link token and the public verify endpoint exchanges it.
 */
export async function signInTestUser(user: TestUser): Promise<TestSession> {
  const { secretKey, publishableKey } = stack()
  const link = await call("/admin/generate_link", secretKey, {
    type: "magiclink",
    email: user.email,
  })
  const s = await call("/verify", publishableKey, {
    type: "magiclink",
    token_hash: link.hashed_token,
  })
  return { accessToken: s.access_token, refreshToken: s.refresh_token, user }
}
