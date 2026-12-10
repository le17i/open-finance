import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

type Value = string | number | boolean | string[]
type Sections = Record<string, Record<string, Value>>

/** Strips a trailing `# comment` that is not inside a quoted string. */
function stripComment(line: string): string {
  let quote = false
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"' && line[i - 1] !== "\\") quote = !quote
    if (line[i] === "#" && !quote) return line.slice(0, i)
  }
  return line
}

function parseValue(raw: string): Value {
  const v = raw.trim()
  if (v.startsWith("[")) {
    const items =
      v.slice(1, v.lastIndexOf("]")).match(/"(?:[^"\\]|\\.)*"/g) ?? []
    return items.map((s) => s.slice(1, -1))
  }
  if (v.startsWith('"')) return v.slice(1, v.lastIndexOf('"'))
  if (v === "true") return true
  if (v === "false") return false
  const n = Number(v)
  return Number.isNaN(n) ? v : n
}

/**
 * Minimal section-aware TOML reader: `[a.b]` headers, `key = value` pairs with
 * strings, booleans, numbers and (multi-line) string arrays. Enough for config.toml.
 */
function parseToml(text: string): Sections {
  const sections: Sections = { "": {} }
  let current = ""
  const lines = text.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = stripComment(lines[i]).trim()
    if (!line) continue
    const header = line.match(/^\[([^\[\]]+)\]$/)
    if (header) {
      current = header[1].trim()
      sections[current] ??= {}
      continue
    }
    const eq = line.indexOf("=")
    if (eq === -1) continue
    const key = line.slice(0, eq).trim()
    let raw = line.slice(eq + 1).trim()
    // Multi-line arrays: keep reading until the closing bracket.
    while (raw.startsWith("[") && !raw.includes("]") && i + 1 < lines.length) {
      raw += " " + stripComment(lines[++i]).trim()
    }
    sections[current][key] = parseValue(raw)
  }
  return sections
}

const configPath = join(process.cwd(), "supabase", "config.toml")

function load(): Sections {
  return parseToml(readFileSync(configPath, "utf8"))
}

describe("toml reader (test helper)", () => {
  it("parses sections, comments, scalars and multi-line arrays", () => {
    const parsed = parseToml(
      [
        'top = "x" # note',
        "[auth]",
        "jwt_expiry = 3600",
        "enable_signup = false",
        "[auth.external.google]",
        "enabled = true",
        "urls = [",
        '  "http://localhost:3000", # a',
        '  "http://127.0.0.1:3000",',
        "]",
      ].join("\n")
    )
    expect(parsed[""].top).toBe("x")
    expect(parsed.auth.jwt_expiry).toBe(3600)
    expect(parsed.auth.enable_signup).toBe(false)
    expect(parsed["auth.external.google"].enabled).toBe(true)
    expect(parsed["auth.external.google"].urls).toEqual([
      "http://localhost:3000",
      "http://127.0.0.1:3000",
    ])
  })
})

describe("supabase/config.toml", () => {
  it("BR-6: the file exists (supabase init has been run)", () => {
    expect(existsSync(configPath), `missing ${configPath}`).toBe(true)
  })

  it("BR-6: Google is the only enabled sign-in method", () => {
    const c = load()
    expect(c["auth.external.google"]?.enabled).toBe(true)

    const otherProviders = Object.entries(c)
      .filter(
        ([name]) =>
          (name.startsWith("auth.external.") &&
            name !== "auth.external.google") ||
          name.startsWith("auth.web3.") ||
          name.startsWith("auth.sms.") ||
          name === "auth.sso"
      )
      .filter(([, kv]) => kv.enabled === true || kv.enable_signup === true)
      .map(([name]) => name)
    expect(otherProviders).toEqual([])

    expect(c["auth.email"]?.enable_signup ?? false).toBe(false)
    expect(c["auth.sms"]?.enable_signup ?? false).toBe(false)
    expect(c.auth?.enable_anonymous_sign_ins ?? false).toBe(false)
  })

  it("BR-6: does not override the default session lifetime", () => {
    const c = load()
    expect(c["auth.sessions"]?.timebox).toBeUndefined()
    expect(c["auth.sessions"]?.inactivity_timeout).toBeUndefined()
    expect(c.auth?.jwt_expiry ?? 3600).toBe(3600)
  })

  it("BR-6 S-7: the OAuth server is enabled with the consent path and dynamic registration", () => {
    const o = load()["auth.oauth_server"]
    expect(o?.enabled).toBe(true)
    expect(o?.authorization_url_path).toBe("/oauth/consent")
    expect(o?.allow_dynamic_registration).toBe(true)
  })

  it("BR-6 S-7: site_url and redirect allowlist list only localhost app URLs, no wildcard", () => {
    const auth = load().auth ?? {}
    const urls = [
      auth.site_url,
      ...((auth.additional_redirect_urls as string[] | undefined) ?? []),
    ]
    expect(auth.site_url, "site_url must be set").toBeTypeOf("string")
    for (const url of urls) {
      expect(String(url)).not.toContain("*")
      expect(["localhost", "127.0.0.1"]).toContain(
        new URL(String(url)).hostname
      )
    }
  })
})
