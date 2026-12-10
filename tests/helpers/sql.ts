import postgres from "postgres"
import { stack } from "./supabase-env"

const clients = new Set<postgres.Sql>()

/** Opens a plain connection as the `postgres` superuser (seeding and assertions only). */
export function openSql(max = 4): postgres.Sql {
  const c = postgres(stack().dbUrl, { max, onnotice: () => {} })
  clients.add(c)
  return c
}

let shared: postgres.Sql | undefined

/** Shared superuser client, created on first use. */
export const adminSql: postgres.Sql = new Proxy(function () {} as never, {
  apply: (_t, _this, args) =>
    (shared ??= openSql())(...(args as [TemplateStringsArray])),
  get: (_t, prop) => Reflect.get((shared ??= openSql()), prop),
})

/** Closes every client opened through this module. */
export async function closeAll(): Promise<void> {
  await Promise.all([...clients].map((c) => c.end({ timeout: 2 })))
  clients.clear()
  shared = undefined
}
