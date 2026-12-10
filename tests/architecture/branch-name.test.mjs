// Proves the branch naming rule from docs/BRANCHES.md.
import assert from "node:assert/strict"
import { test } from "node:test"
import { checkBranchName } from "../../scripts/check-branch-name.mjs"

const valid = [
  "feat/accounts",
  "feat/credit-card-statements",
  "feat/accounts-p1-schema",
  "fix/budget-rounding",
  "refactor/period-helpers",
  "chore/branch-naming",
  "tests/accounts-e2e",
  "main",
  "dependabot/npm_and_yarn/next-16.5.0",
  "renovate/drizzle-orm-0.x",
]

const invalid = [
  ["feature/accounts", "unknown type"],
  ["docs/readme", "type outside the list"],
  ["feat/", "empty name"],
  ["feat", "no slash"],
  ["feat/Accounts", "upper case"],
  ["feat/credit_cards", "underscore"],
  ["feat/x/y", "nested"],
  ["feat/-x", "leading hyphen"],
  ["feat/x-", "trailing hyphen"],
  ["feat/x--y", "double hyphen"],
  ["my-branch", "no type"],
  [
    "claude/project-thread-abc123",
    "agent session branches follow the convention too",
  ],
]

for (const name of valid) {
  test(`accepts ${name}`, () => {
    assert.equal(checkBranchName(name), null)
  })
}

for (const [name, why] of invalid) {
  test(`rejects ${name} (${why})`, () => {
    assert.match(checkBranchName(name) ?? "", /docs\/BRANCHES\.md/)
  })
}
