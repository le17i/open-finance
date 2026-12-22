// R-5: at most 5 concurrent previews.
import assert from "node:assert/strict"
import { test } from "node:test"
import { checkCap, MAX_PREVIEWS } from "./cap.mjs"

test("R-5 the cap is 5", () => {
  assert.equal(MAX_PREVIEWS, 5)
})

test("R-5 allows a new preview below the cap", () => {
  assert.doesNotThrow(() =>
    checkCap({ existing: ["pr-1", "pr-2", "pr-3", "pr-4"], branch: "pr-9" }),
  )
})

test("R-5 refuses the sixth concurrent preview with a clear message", () => {
  const existing = ["pr-1", "pr-2", "pr-3", "pr-4", "pr-5"]
  assert.throws(
    () => checkCap({ existing, branch: "pr-9" }),
    /5 previews .*pr-9/s,
  )
})

test("R-2 updating an existing preview never counts against the cap", () => {
  const existing = ["pr-1", "pr-2", "pr-3", "pr-4", "pr-5"]
  assert.doesNotThrow(() => checkCap({ existing, branch: "pr-3" }))
})

test("R-5 branches that are not previews (main, staging) are not counted", () => {
  const existing = ["main", "staging", "pr-1", "pr-2", "pr-3", "pr-4"]
  assert.doesNotThrow(() => checkCap({ existing, branch: "pr-9" }))
})
