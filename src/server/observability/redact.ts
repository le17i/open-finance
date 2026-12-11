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
  "notes",
  "memo",
  "merchant",
  "payee",
  "pixKey",
  "cvv",
  "jwt",
  "street",
  "cep",
  "birthDate",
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
// Bounds both the cost of scrubbing and the size of a log line.
const MAX_STRING = 2_000
const TRUNCATED = "…[truncated]"

// Letters and digits only, in a canonical form: `E.mail`, `e\u200bmail` and `ｅmail` all become `email`.
const normalizeKey = (key: string) =>
  key
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "")

const EXACT_KEYS = new Set(SENSITIVE_KEYS.map(normalizeKey))
// Keys that merely contain these words are sensitive too: `customerEmail`, `phoneNumber`, `userPassword`.
const KEY_PARTS = [
  "email",
  "phone",
  "address",
  "document",
  "cpf",
  "cnpj",
  "iban",
  "password",
  "token",
  "secret",
  "cookie",
  "authorization",
  "apikey",
  "cardnumber",
  "accountnumber",
  "description",
  "merchant",
  "payee",
  "pixkey",
  "cvv",
  "jwt",
  "street",
  "birthdate",
]
// `ownerName`, `displayName`, ...: a name of a person; `errorName` is a class name.
const NAME_SUFFIX = "name"
const NOT_PERSONAL = new Set(["errorname"])

// Whether a key holds a value that must not be logged, whatever its content.
function isSensitiveKey(key: string): boolean {
  const normalized = normalizeKey(key)
  if (EXACT_KEYS.has(normalized)) return true
  if (NOT_PERSONAL.has(normalized)) return false
  if (normalized.endsWith(NAME_SUFFIX)) return true
  return KEY_PARTS.some((part) => normalized.includes(part))
}

// `id`, `userId`, `wallet_id`: keys that name a thing by its id.
const isIdKey = (key: string) =>
  key === "id" || /[a-z0-9]Id$/.test(key) || /[_.-]id$/i.test(key)
// An id is a short token of letters, digits and `_ : -`: no spaces, no `@`, no dots
// (a dotted value is a JWT or a name).
const ID_VALUE = /^[A-Za-z0-9_:-]{1,128}$/
// `cardId`, `cpf_id`, `tokenId` name a sensitive thing: its value is not an opaque id.
const isSensitiveIdKey = (key: string) =>
  isSensitiveKey(key.replace(/[_.-]?id$/i, ""))

// Eleven or more digits (any script), optionally separated by spaces, dots, dashes, slashes
// or brackets: cards, accounts, documents and phones, formatted or not.
const LONG_NUMBER = /\(?\p{Nd}(?:[\s.\-/()]{0,3}\p{Nd}){10,}/gu
const EMAIL_CHAR = /[\p{L}\p{N}._%+'-]/u

// Replaces every email in the text, scanning once from left to right.
function scrubEmails(text: string): string {
  let out = ""
  let cursor = 0
  for (let at = text.indexOf("@"); at !== -1; at = text.indexOf("@", at + 1)) {
    let left = at
    while (left > cursor && EMAIL_CHAR.test(text[left - 1])) left--
    let right = at + 1
    while (right < text.length && EMAIL_CHAR.test(text[right])) right++
    // A dot ending a sentence is not part of the address.
    while (right > at + 1 && text[right - 1] === ".") right--
    const domain = text.slice(at + 1, right)
    if (left < at && domain.indexOf(".") > 0 && !domain.endsWith(".")) {
      out += text.slice(cursor, left) + REDACTED
      cursor = right
      at = right - 1
    }
  }
  return out + text.slice(cursor)
}

/**
 * Removes emails and long digit sequences from free text and caps its length.
 *
 * @param text - A string that may contain personal data.
 * @returns The text with those parts replaced by `[redacted]`, at most about 2,000 characters.
 */
export function scrubText(text: string): string {
  const bounded =
    text.length > MAX_STRING ? text.slice(0, MAX_STRING) + TRUNCATED : text
  return scrubEmails(bounded).replace(LONG_NUMBER, REDACTED)
}

function walk(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (typeof value === "string") return scrubText(value)
  if (value === null || typeof value !== "object") return value
  if (value instanceof Error) {
    return { name: scrubText(value.name), message: scrubText(value.message) }
  }
  if (depth >= MAX_DEPTH) return "[truncated]"
  if (seen.has(value)) return "[circular]"
  seen.add(value)
  if (Array.isArray(value)) {
    return value.map((item) => walk(item, depth + 1, seen))
  }
  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) {
    const safeKey = scrubText(key)
    // An id key keeps an id-shaped value: ids identify, they do not describe a person.
    if (isIdKey(key) && !isSensitiveIdKey(key)) {
      if (typeof item !== "string") out[safeKey] = walk(item, depth + 1, seen)
      else out[safeKey] = ID_VALUE.test(item) ? item : REDACTED
    } else if (isSensitiveKey(key)) out[safeKey] = REDACTED
    else out[safeKey] = walk(item, depth + 1, seen)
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
