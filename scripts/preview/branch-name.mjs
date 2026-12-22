// Preview branch naming (ADR-0004, R-2).

/**
 * Builds the name of the Supabase preview branch for a pull request.
 * The name comes only from the integer PR number, never from the PR title or
 * branch name, so it is safe to use in shell commands.
 * @param {number | string} prNumber positive integer, as a number or a digit string
 * @returns {string} `pr-<number>`
 * @throws {Error} when the value is not a positive integer
 */
export function previewBranchName(prNumber) {
  const text = typeof prNumber === "number" ? String(prNumber) : prNumber
  const ok =
    typeof text === "string" &&
    /^[1-9][0-9]*$/.test(text) &&
    Number.isSafeInteger(Number(text))
  if (!ok) throw new Error(`Invalid PR number: expected a positive integer`)
  return `pr-${text}`
}

/** Matches the names produced by {@link previewBranchName}. */
export const PREVIEW_BRANCH = /^pr-([1-9][0-9]*)$/
