import "server-only"
import { cookies } from "next/headers"
import { returnPathSchema } from "./schemas"

/** Name of the short-lived cookie that carries the return path across the Google round trip. */
export const RETURN_PATH_COOKIE = "of-next"

const COOKIE_PATH = "/auth"
const MAX_AGE_SECONDS = 600

/**
 * Stores a valid return path in the `of-next` cookie. An invalid or missing value
 * is not stored, so sign-in still starts, and the cookie is always expired on
 * `/auth`: cookies with `Path=/auth` are not sent to `/sign-in`, so the action
 * cannot see a stale one and must not look for it. The path never goes into the
 * provider URL.
 *
 * @param next - The untrusted return path.
 */
export async function storeReturnPath(next: unknown): Promise<void> {
  const parsed = returnPathSchema.safeParse(next)
  const store = await cookies()
  if (!parsed.success) {
    // A stale value must not send the next sign-in to an old destination.
    store.set(RETURN_PATH_COOKIE, "", { path: COOKIE_PATH, maxAge: 0 })
    return
  }
  store.set(RETURN_PATH_COOKIE, parsed.data, {
    httpOnly: true,
    sameSite: "lax",
    // Read at call time, so the flag follows the environment of the request.
    secure: process.env.NODE_ENV === "production",
    path: COOKIE_PATH,
    maxAge: MAX_AGE_SECONDS,
  })
}

/**
 * Reads the `of-next` cookie and clears it, whatever it holds.
 *
 * @returns The stored return path when it is valid, otherwise `undefined`.
 */
export async function takeReturnPath(): Promise<string | undefined> {
  const store = await cookies()
  const raw = store
    .getAll()
    .find((cookie) => cookie.name === RETURN_PATH_COOKIE)?.value
  if (raw === undefined) return undefined
  // The cookie was set on `/auth`, so it must be cleared on the same path.
  store.set(RETURN_PATH_COOKIE, "", { path: COOKIE_PATH, maxAge: 0 })
  const parsed = returnPathSchema.safeParse(raw)
  return parsed.success ? parsed.data : undefined
}
