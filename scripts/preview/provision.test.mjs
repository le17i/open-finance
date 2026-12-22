// R-1, R-2, R-5: create or update the preview branch of a PR and wait until it is usable.
import assert from "node:assert/strict"
import { test } from "node:test"
import { provision } from "./provision.mjs"

const REF = "abcdefghijklmnopqrst"
const noWait = async () => {}

/** Fake CLI: `branches` is the current list, `statuses` the successive `get` statuses. */
function fakeCli({ branches = [], statuses = ["ACTIVE_HEALTHY"] } = {}) {
  const calls = []
  let get = 0
  const run = (args) => {
    calls.push(args)
    if (args[1] === "list") {
      return JSON.stringify(
        branches.map((name) => ({ name, created_at: "2026-12-01T00:00:00Z" }))
      )
    }
    if (args[1] === "get") {
      return JSON.stringify({
        name: args[2],
        status: statuses[Math.min(get++, statuses.length - 1)],
      })
    }
    return ""
  }
  return { run, calls }
}
const verbs = (calls) => calls.map((c) => c[1])

test("R-2 creates the branch when it does not exist, then waits for it", async () => {
  const { run, calls } = fakeCli({
    statuses: ["CREATING_PROJECT", "RUNNING_MIGRATIONS", "ACTIVE_HEALTHY"],
  })
  const out = await provision({
    run,
    projectRef: REF,
    prNumber: 32,
    sleep: noWait,
  })
  assert.deepEqual(verbs(calls), ["list", "create", "get", "get", "get"])
  assert.equal(out.name, "pr-32")
  assert.equal(out.created, true)
})

test("R-2 an existing branch is reused, not created again", async () => {
  const { run, calls } = fakeCli({ branches: ["main", "pr-32"] })
  const out = await provision({
    run,
    projectRef: REF,
    prNumber: 32,
    sleep: noWait,
  })
  assert.ok(!verbs(calls).includes("create"))
  assert.equal(out.created, false)
})

test("R-5 refuses to create the sixth preview and creates nothing", async () => {
  const { run, calls } = fakeCli({
    branches: ["pr-1", "pr-2", "pr-3", "pr-4", "pr-5"],
  })
  await assert.rejects(
    provision({ run, projectRef: REF, prNumber: 9, sleep: noWait }),
    /5 previews/
  )
  assert.ok(!verbs(calls).includes("create"))
})

test("R-14 a failed status stops the wait with a clear error", async () => {
  const { run } = fakeCli({
    statuses: ["RUNNING_MIGRATIONS", "MIGRATIONS_FAILED"],
  })
  await assert.rejects(
    provision({ run, projectRef: REF, prNumber: 32, sleep: noWait }),
    /MIGRATIONS_FAILED/
  )
})

test("R-14 a branch that never becomes healthy times out", async () => {
  const { run } = fakeCli({ statuses: ["CREATING_PROJECT"] })
  let t = 0
  await assert.rejects(
    provision({
      run,
      projectRef: REF,
      prNumber: 32,
      sleep: noWait,
      now: () => (t += 60_000),
      timeoutMs: 300_000,
    }),
    /timed out/i
  )
})
