// Test-only identities for previews (ADR-0004, R-3). Passwords come from a secret.

/** Users created on every preview branch. Reserved `example.test` addresses only. */
export const PREVIEW_TEST_USERS = [
  { email: "alice@example.test", name: "Preview Alice" },
  { email: "bob@example.test", name: "Preview Bob" },
]

/**
 * Finds email addresses in a text that are not on the reserved `example.test` domain.
 * @param {string} text seed file content
 * @returns {string[]} addresses that look real
 */
export function findNonTestEmails(text) {
  const found = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)
  return (found ?? []).filter(
    (email) => !email.toLowerCase().endsWith("@example.test")
  )
}
