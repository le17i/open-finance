import "server-only"
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js"

/** Transaction handle passed to the callback. */
export type UserTx = PostgresJsDatabase

/** Verified identity the database sees as `auth.uid()`. */
export type UserClaims = { sub: string; role: "authenticated" }

/**
 * Runs a function in one transaction as the `authenticated` role with the user's claims, so RLS applies (BR-2).
 *
 * @param claims - Claims built from a verified user; `sub` is the auth user id.
 * @param fn - Work to run with the transaction handle.
 * @returns Whatever `fn` returns.
 * @throws On invalid claims (before any SQL) or when `fn` throws, after rolling back.
 */
export async function withUserDb<T>(
  claims: UserClaims,
  fn: (tx: UserTx) => Promise<T>
): Promise<T> {
  void claims
  void fn
  throw new Error("not implemented")
}
