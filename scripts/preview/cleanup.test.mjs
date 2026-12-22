// R-4: delete the preview of a closed PR, and sweep orphans and expired previews.
import assert from "node:assert/strict"
import { test } from "node:test"
import { deletePreview, sweepPreviews } from "./cleanup.mjs"

const REF = "abcdefghijklmnopqrst"
const now = new Date("2026-12-22T12:00:00Z")

function fakeCli(branches) {
  const calls = []
  const run = (args) => {
    calls.push(args)
    if (args[1] === "list") {
      return JSON.stringify(
        branches.map(([name, created_at]) => ({ name, created_at }))
      )
    }
    return ""
  }
  return { run, calls }
}
const deleted = (calls) =>
  calls.filter((c) => c[1] === "delete").map((c) => c[2])

test("R-4 deletes the branch of a PR when it exists", () => {
  const { run, calls } = fakeCli([
    ["main", "2026-01-01T00:00:00Z"],
    ["pr-7", "2026-12-20T00:00:00Z"],
  ])
  assert.equal(deletePreview({ run, projectRef: REF, prNumber: 7 }), true)
  assert.deepEqual(deleted(calls), ["pr-7"])
})

test("R-4 deleting a missing preview succeeds and does nothing (idempotent)", () => {
  const { run, calls } = fakeCli([["main", "2026-01-01T00:00:00Z"]])
  assert.equal(deletePreview({ run, projectRef: REF, prNumber: 7 }), false)
  assert.deepEqual(deleted(calls), [])
})

test("R-4 the sweep deletes closed-PR and expired previews and nothing else", () => {
  const { run, calls } = fakeCli([
    ["main", "2025-01-01T00:00:00Z"],
    ["pr-1", "2026-12-20T00:00:00Z"],
    ["pr-2", "2026-12-20T00:00:00Z"],
    ["pr-3", "2026-11-01T00:00:00Z"],
  ])
  const out = sweepPreviews({ run, projectRef: REF, openPrs: [2, 3], now })
  assert.deepEqual(deleted(calls), ["pr-1", "pr-3"])
  assert.deepEqual(out, [
    { name: "pr-1", reason: "pr-closed" },
    { name: "pr-3", reason: "expired" },
  ])
})
