import "server-only"

/** Replacement for a value that must not reach the logs. */
export const REDACTED = "[redacted]"

/**
 * Keys whose values are never logged: personal data and secrets. Log the id of the
 * person or thing instead (`userId`, `walletId`, ...). Keys are matched in any letter
 * case, ignoring `_`, `-` and spaces.
 */
export const SENSITIVE_KEYS = [
  "name",
  "fullName",
  "firstName",
  "lastName",
  "email",
  "phone",
  "address",
  "document",
  "cpf",
  "cnpj",
  "card",
  "cardNumber",
  "account",
  "accountNumber",
  "iban",
  "description",
  "note",
  "token",
  "accessToken",
  "refreshToken",
  "password",
  "authorization",
  "apiKey",
  "secret",
  "cookie",
] as const

const MAX_DEPTH = 8
const normalize = (key: string) => key.toLowerCase().replace(/[\s_-]/g, "")
const SENSITIVE = new Set(SENSITIVE_KEYS.map(normalize))
const EMAIL = /[^\s@<>()[\]",;:]+@[^\s@<>()[\]",;:]+\.[^\s@<>()[\]",;:]+/g
// Eleven or more digits, optionally separated by spaces or dashes: cards, accounts, documents.
const LONG_NUMBER = /\d(?:[ -]?\d){10,}/g
const ID_KEY = /id$/i

/**
 * Removes emails and long digit sequences from free text.
 *
 * @param text - A string that may contain personal data.
 * @returns The text with those parts replaced by `[redacted]`.
 */
export function scrubText(text: string): string {
  return text.replace(EMAIL, REDACTED).replace(LONG_NUMBER, REDACTED)
}

function walk(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (typeof value === "string") return scrubText(value)
  if (value === null || typeof value !== "object") return value
  if (value instanceof Error) {
    return { name: value.name, message: scrubText(value.message) }
  }
  if (depth >= MAX_DEPTH) return "[truncated]"
  if (seen.has(value)) return "[circular]"
  seen.add(value)
  if (Array.isArray(value)) {
    return value.map((item) => walk(item, depth + 1, seen))
  }
  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) {
    if (SENSITIVE.has(normalize(key))) out[key] = REDACTED
    // Ids pass as they are: they identify, they do not describe a person.
    else if (ID_KEY.test(key) && typeof item === "string") out[key] = item
    else out[key] = walk(item, depth + 1, seen)
  }
  seen.delete(value)
  return out
}

/**
 * Removes personal data and secrets from a log payload, keeping ids, numbers and flags.
 *
 * @param value - Any value found in `data`.
 * @returns A copy with sensitive keys and values replaced by `[redacted]`; the input is not changed.
 */
export function redact(value: unknown): unknown {
  return walk(value, 0, new WeakSet())
}
