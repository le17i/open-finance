// R-4: the sweeper deletes previews of closed PRs and previews older than 14 days.
import assert from "node:assert/strict"
import { test } from "node:test"
import { selectExpired, TTL_DAYS } from "./sweep.mjs"

const now = new Date("2026-12-22T12:00:00Z")
const daysAgo = (n) => new Date(now.getTime() - n * 86_400_000).toISOString()

test("R-4 the time to live is 14 days", () => {
  assert.equal(TTL_DAYS, 14)
})

test("R-4 deletes previews whose PR is no longer open", () => {
  const out = selectExpired({
    branches: [
      { name: "pr-1", createdAt: daysAgo(1) },
      { name: "pr-2", createdAt: daysAgo(1) },
    ],
    openPrs: [2],
    now,
  })
  assert.deepEqual(out, [{ name: "pr-1", reason: "pr-closed" }])
})

test("R-4 deletes open-PR previews older than the TTL", () => {
  const out = selectExpired({
    branches: [
      { name: "pr-3", createdAt: daysAgo(15) },
      { name: "pr-4", createdAt: daysAgo(13) },
    ],
    openPrs: [3, 4],
    now,
  })
  assert.deepEqual(out, [{ name: "pr-3", reason: "expired" }])
})

test("R-4 never selects branches that are not previews", () => {
  const out = selectExpired({
    branches: [
      { name: "main", createdAt: daysAgo(400) },
      { name: "staging", createdAt: daysAgo(400) },
      { name: "pr-12x", createdAt: daysAgo(400) },
    ],
    openPrs: [],
    now,
  })
  assert.deepEqual(out, [])
})

test("R-4 a PR that is closed wins over a young branch, and nothing is selected twice", () => {
  const out = selectExpired({
    branches: [{ name: "pr-5", createdAt: daysAgo(30) }],
    openPrs: [],
    now,
  })
  assert.equal(out.length, 1)
  assert.equal(out[0].reason, "pr-closed")
})
