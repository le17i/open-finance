#!/usr/bin/env node
// Checks a branch name against docs/BRANCHES.md.
// Usage: node scripts/check-branch-name.mjs [branch]   (defaults to the current branch)
import { execFileSync } from "node:child_process"
import { pathToFileURL } from "node:url"

const TYPES = ["feat", "fix", "refactor", "chore", "tests"]
const KEBAB = "[a-z0-9]+(?:-[a-z0-9]+)*"
const WORK = new RegExp(`^(?:${TYPES.join("|")})/${KEBAB}$`)
// Not human work branches: the default branch and branches created by tooling.
const EXEMPT = /^(?:main|(?:dependabot|renovate|claude)\/.+)$/

/**
 * Validates a branch name.
 * @param {string} name branch name without the `refs/heads/` prefix
 * @returns {string | null} `null` when valid, otherwise a message explaining the rule
 */
export function checkBranchName(name) {
  if (EXEMPT.test(name) || WORK.test(name)) return null
  return `Invalid branch name "${name}". Use <type>/<kebab-case-name> with type one of ${TYPES.join(", ")} (e.g. feat/credit-card-statements). See docs/BRANCHES.md.`
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const name =
    process.argv[2] ??
    execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
      encoding: "utf8",
    }).trim()
  const problem = checkBranchName(name)
  if (problem) {
    console.error(problem)
    process.exit(1)
  }
}
