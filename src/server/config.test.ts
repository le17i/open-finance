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

/** Each check returns a list of problems; empty means the config is acceptable. */
function signInProblems(c: Sections): string[] {
  const problems: string[] = []
  if (c["auth.external.google"]?.enabled !== true) problems.push("google off")
  for (const [name, kv] of Object.entries(c)) {
    const other =
      (name.startsWith("auth.external.") && name !== "auth.external.google") ||
      name.startsWith("auth.web3.") ||
      name.startsWith("auth.sms.") ||
      name === "auth.sso"
    if (other && (kv.enabled === true || kv.enable_signup === true)) {
      problems.push(`${name} enabled`)
    }
  }
  // Explicit false is required: absent is not proven.
  if (c["auth.email"]?.enabled !== false) problems.push("auth.email.enabled")
  if (c["auth.sms"]?.enabled !== false) problems.push("auth.sms.enabled")
  if ((c["auth.email"]?.enable_signup ?? false) !== false)
    problems.push("auth.email.enable_signup")
  if ((c["auth.sms"]?.enable_signup ?? false) !== false)
    problems.push("auth.sms.enable_signup")
  if ((c.auth?.enable_anonymous_sign_ins ?? false) !== false)
    problems.push("anonymous sign-ins")
  return problems
}

function sessionProblems(c: Sections): string[] {
  const problems: string[] = []
  if (c["auth.sessions"]?.timebox !== undefined) problems.push("timebox")
  if (c["auth.sessions"]?.inactivity_timeout !== undefined)
    problems.push("inactivity_timeout")
  if ((c.auth?.jwt_expiry ?? 3600) !== 3600) problems.push("jwt_expiry")
  return problems
}

function redirectProblems(c: Sections): string[] {
  const auth = c.auth ?? {}
  if (typeof auth.site_url !== "string") return ["site_url missing"]
  const urls = [
    auth.site_url,
    ...((auth.additional_redirect_urls as string[] | undefined) ?? []),
  ]
  const problems: string[] = []
  for (const url of urls) {
    if (url.includes("*")) problems.push(`wildcard ${url}`)
    try {
      const host = new URL(url.replace("*", "x")).hostname
      if (!["localhost", "127.0.0.1"].includes(host))
        problems.push(`host ${host}`)
    } catch {
      problems.push(`invalid ${url}`)
    }
  }
  return problems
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

const good = `
[auth]
site_url = "http://localhost:3000"
additional_redirect_urls = ["http://127.0.0.1:3000"]
jwt_expiry = 3600
enable_anonymous_sign_ins = false
[auth.email]
enabled = false
[auth.sms]
enabled = false
[auth.external.google]
enabled = true
`

function hostile(extra: string, replace?: [string, string]): Sections {
  const base = replace ? good.replace(replace[0], replace[1]) : good
  return parseToml(base + extra)
}

describe("BR-6 S-7 checks reject hostile configs (fixtures)", () => {
  it("BR-6: accepts the good fixture", () => {
    const c = parseToml(good)
    expect(signInProblems(c)).toEqual([])
    expect(sessionProblems(c)).toEqual([])
    expect(redirectProblems(c)).toEqual([])
  })

  it("BR-6: rejects email enabled", () => {
    const c = hostile("", [
      "[auth.email]\nenabled = false",
      "[auth.email]\nenabled = true",
    ])
    expect(signInProblems(c)).toContain("auth.email.enabled")
  })

  it("BR-6: rejects email or sms without an explicit enabled = false", () => {
    const c = hostile("", ["[auth.email]\nenabled = false\n", ""])
    expect(signInProblems(c)).toContain("auth.email.enabled")
    const s = hostile("", ["[auth.sms]\nenabled = false\n", ""])
    expect(signInProblems(s)).toContain("auth.sms.enabled")
  })

  it("BR-6: rejects sms enabled", () => {
    const c = hostile("", [
      "[auth.sms]\nenabled = false",
      "[auth.sms]\nenabled = true",
    ])
    expect(signInProblems(c)).toContain("auth.sms.enabled")
  })

  it("BR-6: rejects a second external provider", () => {
    const c = hostile("[auth.external.github]\nenabled = true\n")
    expect(signInProblems(c)).toContain("auth.external.github enabled")
  })

  it("BR-6: rejects anonymous sign-ins", () => {
    const c = hostile("", [
      "enable_anonymous_sign_ins = false",
      "enable_anonymous_sign_ins = true",
    ])
    expect(signInProblems(c)).toContain("anonymous sign-ins")
  })

  it("BR-6: rejects a session timebox, inactivity timeout or custom jwt_expiry", () => {
    expect(
      sessionProblems(hostile('[auth.sessions]\ntimebox = "24h"\n'))
    ).toContain("timebox")
    expect(
      sessionProblems(hostile('[auth.sessions]\ninactivity_timeout = "8h"\n'))
    ).toContain("inactivity_timeout")
    expect(
      sessionProblems(hostile("", ["jwt_expiry = 3600", "jwt_expiry = 60"]))
    ).toContain("jwt_expiry")
  })

  it("BR-6 S-7: rejects wildcard and non-localhost redirects", () => {
    const w = hostile("", [
      '["http://127.0.0.1:3000"]',
      '["http://localhost:*"]',
    ])
    expect(redirectProblems(w).join()).toContain("wildcard")
    const h = hostile("", [
      'site_url = "http://localhost:3000"',
      'site_url = "https://evil.example"',
    ])
    expect(redirectProblems(h)).toContain("host evil.example")
  })
})

describe("supabase/config.toml", () => {
  it("BR-6: the file exists (supabase init has been run)", () => {
    expect(existsSync(configPath), `missing ${configPath}`).toBe(true)
  })

  it("BR-6: Google is the only enabled sign-in method", () => {
    expect(signInProblems(load())).toEqual([])
  })

  it("BR-6: does not override the default session lifetime", () => {
    expect(sessionProblems(load())).toEqual([])
  })

  it("BR-6 S-7: the OAuth server is enabled with the consent path and dynamic registration", () => {
    const o = load()["auth.oauth_server"]
    expect(o?.enabled).toBe(true)
    expect(o?.authorization_url_path).toBe("/oauth/consent")
    expect(o?.allow_dynamic_registration).toBe(true)
  })

  it("BR-6 S-7: site_url and redirect allowlist list only localhost app URLs, no wildcard", () => {
    expect(redirectProblems(load())).toEqual([])
  })
})
