import { describe, expect, it } from "vitest"
import { parseEnv } from "./env"

const valid = {
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key-value",
  DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
}
const names = Object.keys(valid) as (keyof typeof valid)[]
const SECRET = "SECRET-s3cr3t-do-not-leak-9f8e7d"

function message(source: Record<string, string | undefined>): string {
  try {
    parseEnv(source)
  } catch (e) {
    return e instanceof Error ? e.message : String(e)
  }
  return ""
}

describe("parseEnv", () => {
  it("Phase0: a valid environment parses into typed values", () => {
    expect(parseEnv(valid)).toEqual(valid)
  })

  it("Phase0: extra variables are ignored", () => {
    const parsed = parseEnv({ ...valid, PATH: "/bin", OTHER: "x" })
    expect(parsed).toEqual(valid)
    expect(parsed).not.toHaveProperty("PATH")
  })

  it.each(names)("Phase0: missing %s is rejected and named", (name) => {
    const source: Record<string, string | undefined> = { ...valid }
    delete source[name]
    expect(() => parseEnv(source)).toThrow(name)
  })

  it.each(names)("Phase0: empty %s is rejected and named", (name) => {
    expect(() => parseEnv({ ...valid, [name]: "" })).toThrow(name)
  })

  it.each([
    ["NEXT_PUBLIC_SUPABASE_URL", `not a url ${SECRET}`],
    ["DATABASE_URL", `https://example.com/${SECRET}`],
    ["DATABASE_URL", `not-a-url-${SECRET}`],
    ["NEXT_PUBLIC_SITE_URL", `no-scheme-${SECRET}`],
  ])(
    "Phase0: malformed %s is rejected, named, and its value is not leaked",
    (name, bad) => {
      const m = message({ ...valid, [name]: bad })
      expect(m).toContain(name)
      expect(m).not.toContain(SECRET)
    }
  )

  it("Phase0: a bad anon key (whitespace only) never leaks the other values", () => {
    const m = message({ ...valid, NEXT_PUBLIC_SUPABASE_ANON_KEY: "   " })
    expect(m).toContain("NEXT_PUBLIC_SUPABASE_ANON_KEY")
    expect(m).not.toContain("postgres:postgres")
  })

  it("Phase0: all bad variables are listed in one error", () => {
    const m = message({})
    for (const name of names) expect(m).toContain(name)
  })

  it("R-10: LOG_LEVEL and SERVICE_NAME are optional", () => {
    expect(parseEnv(valid)).toEqual(valid)
    expect(
      parseEnv({
        ...valid,
        LOG_LEVEL: "debug",
        SERVICE_NAME: "open-finance-web",
      })
    ).toEqual({
      ...valid,
      LOG_LEVEL: "debug",
      SERVICE_NAME: "open-finance-web",
    })
  })

  it("R-10: an unknown LOG_LEVEL is rejected and named", () => {
    expect(() => parseEnv({ ...valid, LOG_LEVEL: "loud" })).toThrow("LOG_LEVEL")
  })

  it("R-10: an empty SERVICE_NAME is rejected and named", () => {
    expect(() => parseEnv({ ...valid, SERVICE_NAME: "" })).toThrow(
      "SERVICE_NAME"
    )
  })

  it("R-10: provider variables are optional and accepted when set", () => {
    const providers = {
      RESEND_API_KEY: "re_key",
      EMAIL_FROM: "Open Finance <noreply@example.com>",
      INNGEST_EVENT_KEY: "event-key",
      INNGEST_SIGNING_KEY: "signing-key",
    }
    expect(parseEnv({ ...valid, ...providers })).toEqual({
      ...valid,
      ...providers,
    })
  })

  it.each([
    "RESEND_API_KEY",
    "EMAIL_FROM",
    "INNGEST_EVENT_KEY",
    "INNGEST_SIGNING_KEY",
  ])("R-10: an empty %s is rejected and named, without its value", (name) => {
    expect(() => parseEnv({ ...valid, [name]: "" })).toThrow(name)
  })
})
