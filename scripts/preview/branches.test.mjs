// R-1, R-2, R-4, R-5: Supabase branch operations go through the CLI with fixed argument lists.
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  createBranch,
  deleteBranch,
  getBranch,
  listBranches,
} from "./branches.mjs"

const REF = "abcdefghijklmnopqrst"

/** Fake CLI runner that records calls and returns canned stdout. */
function fakeRun(stdout = "[]") {
  const calls = []
  const run = (args) => {
    calls.push(args)
    return stdout
  }
  return { run, calls }
}

test("R-1 list asks the linked parent project for JSON", () => {
  const { run, calls } = fakeRun(
    JSON.stringify([
      { name: "main", created_at: "2026-01-01T00:00:00Z" },
      { name: "pr-3", created_at: "2026-12-01T00:00:00Z" },
    ])
  )
  const out = listBranches({ run, projectRef: REF })
  assert.deepEqual(calls[0], [
    "branches",
    "list",
    `--remote=${REF}`,
    "-o",
    "json",
  ])
  assert.deepEqual(out, [
    { name: "main", createdAt: "2026-01-01T00:00:00Z" },
    { name: "pr-3", createdAt: "2026-12-01T00:00:00Z" },
  ])
})

test("R-2 create uses the pr-<n> name, never persistent, never with data (R-3)", () => {
  const { run, calls } = fakeRun()
  createBranch({ run, projectRef: REF, prNumber: 32 })
  assert.deepEqual(calls[0], [
    "branches",
    "create",
    "pr-32",
    `--remote=${REF}`,
    "--yes",
  ])
  for (const flag of ["--persistent", "--with-data"]) {
    assert.ok(!calls[0].includes(flag), flag)
  }
})

test("R-2 create refuses an invalid PR number before running anything", () => {
  const { run, calls } = fakeRun()
  assert.throws(
    () => createBranch({ run, projectRef: REF, prNumber: "1; id" }),
    /PR number/
  )
  assert.equal(calls.length, 0)
})

test("R-4 delete targets only pr-<n> branches", () => {
  const { run, calls } = fakeRun()
  deleteBranch({ run, projectRef: REF, name: "pr-7" })
  assert.deepEqual(calls[0], [
    "branches",
    "delete",
    "pr-7",
    `--remote=${REF}`,
    "--yes",
  ])
  for (const name of ["main", "staging", "pr-7; id", "--persistent"]) {
    assert.throws(
      () => deleteBranch({ run, projectRef: REF, name }),
      /preview branch/i,
      name
    )
  }
  assert.equal(calls.length, 1)
})

test("R-1 get returns branch details as JSON", () => {
  const { run, calls } = fakeRun('{"name":"pr-4","status":"ACTIVE_HEALTHY"}')
  const out = getBranch({ run, projectRef: REF, name: "pr-4" })
  assert.deepEqual(calls[0], [
    "branches",
    "get",
    "pr-4",
    `--remote=${REF}`,
    "-o",
    "json",
  ])
  assert.equal(out.status, "ACTIVE_HEALTHY")
})

test("R-6 every call validates the project ref", () => {
  const { run } = fakeRun()
  assert.throws(
    () => listBranches({ run, projectRef: "x; id" }),
    /project ref/i
  )
})
