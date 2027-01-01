// R-2: one preview per PR, named only from the integer PR number.
import assert from "node:assert/strict"
import { test } from "node:test"
import { previewBranchName } from "./branch-name.mjs"

test("R-2 builds pr-<number> from an integer", () => {
  assert.equal(previewBranchName(32), "pr-32")
  assert.equal(previewBranchName("32"), "pr-32")
})

test("R-2 rejects anything that is not a positive integer", () => {
  for (const bad of [
    0,
    -1,
    1.5,
    "",
    "32; rm -rf /",
    "$(whoami)",
    "pr-32",
    " 32",
    "032",
    null,
    undefined,
    NaN,
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    assert.throws(() => previewBranchName(bad), /PR number/, String(bad))
  }
})
