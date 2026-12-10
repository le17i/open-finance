import "server-only"
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js"
import postgres from "postgres"
import { env } from "@/server/env"

let db: PostgresJsDatabase | undefined

/**
 * Returns the shared Drizzle client over `postgres`, created on first use from `DATABASE_URL`.
 *
 * @returns The Drizzle database instance.
 */
export function getDb(): PostgresJsDatabase {
  // Unnamed statements keep the client compatible with transaction-mode poolers.
  db ??= drizzle(postgres(env.DATABASE_URL, { max: 10, prepare: false }))
  return db
}
