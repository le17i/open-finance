// R-14: preview-gate always reports one result. R-13: red or missing CI never passes.
import assert from "node:assert/strict"
import { test } from "node:test"
import { gateResult } from "./gate.mjs"

const ok = { check: "success", test: "success", preview: "success" }

test("R-14 green CI and a successful preview pass the gate", () => {
  assert.equal(gateResult(ok).pass, true)
})

test("R-14 a failed or cancelled preview fails the gate", () => {
  for (const preview of ["failure", "cancelled"]) {
    const r = gateResult({ ...ok, preview })
    assert.equal(r.pass, false)
    assert.match(r.message, /preview/i)
  }
})

test("R-13 CI that is not green fails the gate, whatever the preview says", () => {
  for (const [job, result] of [
    ["check", "failure"],
    ["test", "failure"],
    ["check", "cancelled"],
    ["test", "skipped"],
  ]) {
    const r = gateResult({ ...ok, [job]: result })
    assert.equal(r.pass, false, `${job}=${result}`)
    assert.match(r.message, /CI/)
  }
})

test("R-14 a skipped preview job with green CI fails (it must run, even to say no preview)", () => {
  assert.equal(gateResult({ ...ok, preview: "skipped" }).pass, false)
})

test("R-14 unknown results fail closed", () => {
  assert.equal(gateResult({ check: "success", test: "success" }).pass, false)
  assert.equal(gateResult({ ...ok, preview: "weird" }).pass, false)
})
