import "server-only"
import { sql } from "drizzle-orm"
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js"
import { z } from "zod"
import { getDb } from "./client"

/** Transaction handle passed to the callback. */
export type UserTx = Parameters<
  Parameters<PostgresJsDatabase["transaction"]>[0]
>[0]

const claimsSchema = z.object({
  sub: z.uuid(),
  role: z.literal("authenticated"),
})

/** Verified identity the database sees as `auth.uid()`. */
export type UserClaims = z.infer<typeof claimsSchema>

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
  // Validate first so a bad identity never reaches the database.
  const verified = claimsSchema.parse(claims)
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`set local role authenticated`)
    // The third argument `true` scopes the setting to this transaction.
    await tx.execute(
      sql`select set_config('request.jwt.claims', ${JSON.stringify(verified)}, true)`
    )
    return fn(tx)
  })
}
