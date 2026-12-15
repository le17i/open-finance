import { describe, expect, it } from "vitest"
import {
  authorizationIdSchema,
  callbackQuerySchema,
  consentDecisionSchema,
} from "./schemas"

describe("callbackQuerySchema", () => {
  it.each([
    ["a code", { code: "abc" }],
    ["a provider error", { error: "access_denied" }],
    ["nothing", {}],
    ["code and a next path", { code: "abc", next: "/a/b" }],
  ])("T-6: accepts %s", (_name, query) => {
    expect(callbackQuerySchema.safeParse(query).success).toBe(true)
  })

  it.each([
    ["a nested path", "/a/b"],
    ["the root", "/"],
    ["a path with a query string", "/oauth/consent?authorization_id=abc-123"],
    ["a query value that is encoded", "/a?q=%2Fb"],
  ])("T-6: next accepts %s", (_name, next) => {
    const parsed = callbackQuerySchema.safeParse({ code: "c", next })
    expect(parsed.success).toBe(true)
    if (parsed.success) expect(parsed.data.next).toBe(next)
  })

  it.each([
    ["a protocol-relative URL", "//x"],
    ["a protocol-relative URL with a host", "//evil.example/a"],
    ["an absolute URL", "https://x"],
    ["a backslash after the slash", "/\\x"],
    ["a backslash path", "\\x"],
    ["an encoded double slash", "%2f%2fx"],
    ["an encoded second slash", "/%2fx"],
    ["an upper-case encoded double slash", "/%2F%2Fevil.example"],
    ["an encoded backslash", "/%5cx"],
    ["an upper-case encoded backslash", "/%5Cx"],
    ["a path without a leading slash", "a/b"],
    ["a javascript URL", "javascript:alert(1)"],
    ["the empty string", ""],
  ])("T-6: next rejects %s", (_name, next) => {
    expect(callbackQuerySchema.safeParse({ code: "c", next }).success).toBe(
      false
    )
  })

  it.each([
    ["a number", 1],
    ["null", null],
    ["a boolean", true],
    ["an object", {}],
    ["a repeated query parameter (array)", ["/a", "/b"]],
  ])("T-6: next rejects %s", (_name, next) => {
    expect(callbackQuerySchema.safeParse({ code: "c", next }).success).toBe(
      false
    )
  })

  it.each([
    ["code", 1],
    ["code", ["a", "b"]],
    ["error", null],
    ["error", {}],
  ])("T-6: rejects a non-string %s (%j)", (key, value) => {
    expect(callbackQuerySchema.safeParse({ [key]: value }).success).toBe(false)
  })
})

describe("authorizationIdSchema", () => {
  it.each([
    ["a v4 uuid", "3f2b8c1e-9d4a-4e6b-8a57-1c2d3e4f5a6b"],
    ["an upper-case uuid", "3F2B8C1E-9D4A-4E6B-8A57-1C2D3E4F5A6B"],
  ])("T-19: accepts %s", (_name, id) => {
    expect(authorizationIdSchema.safeParse(id).success).toBe(true)
  })

  it.each([
    ["the empty string", ""],
    ["a word", "abc"],
    ["a uuid with a trailing space", "3f2b8c1e-9d4a-4e6b-8a57-1c2d3e4f5a6b "],
    ["a uuid followed by a path", "3f2b8c1e-9d4a-4e6b-8a57-1c2d3e4f5a6b/../x"],
    ["a number", 1],
    ["null", null],
    ["undefined", undefined],
    ["an array", ["3f2b8c1e-9d4a-4e6b-8a57-1c2d3e4f5a6b"]],
  ])("T-19: rejects %s", (_name, id) => {
    expect(authorizationIdSchema.safeParse(id).success).toBe(false)
  })
})

describe("consentDecisionSchema", () => {
  it.each(["approve", "deny"])("T-19: accepts %s", (decision) => {
    expect(consentDecisionSchema.safeParse(decision).success).toBe(true)
  })

  it.each([
    ["an unknown word", "allow"],
    ["a different case", "Approve"],
    ["the empty string", ""],
    ["a boolean", true],
    ["null", null],
    ["undefined", undefined],
  ])("T-19: rejects %s", (_name, decision) => {
    expect(consentDecisionSchema.safeParse(decision).success).toBe(false)
  })
})
