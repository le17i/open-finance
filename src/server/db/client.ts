import "server-only"

/**
 * Returns the shared Drizzle client over `postgres`, created on first use from `DATABASE_URL`.
 *
 * @returns The Drizzle database instance.
 */
export function getDb(): never {
  throw new Error("not implemented")
}
