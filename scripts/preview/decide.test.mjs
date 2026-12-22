// R-11: the workflow reads the decision from step outputs, one `key=value` line each.
import assert from "node:assert/strict"
import { test } from "node:test"
import { formatOutputs } from "./decide.mjs"

test("R-11 formats a decision as GITHUB_OUTPUT lines", () => {
  assert.equal(
    formatOutputs({
      preview: true,
      deleteExisting: false,
      reason: "preview label",
    }),
    "preview=true\ndelete_existing=false\nreason=preview label\n"
  )
})

test("R-6 a reason can never inject another output line", () => {
  const out = formatOutputs({
    preview: false,
    deleteExisting: true,
    reason: "a\nsecret=x",
  })
  assert.equal(out.split("\n").filter(Boolean).length, 3)
  assert.ok(!out.includes("\nsecret="))
})
