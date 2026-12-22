// ADR-0004 section 4.2: workflow input is validated with Zod before any CLI call (R-2, R-6).
import assert from "node:assert/strict"
import { test } from "node:test"
import { parsePrFacts, parseProjectRef } from "./config.mjs"

const env = {
  PR_NUMBER: "32",
  BASE_REF: "main",
  BASE_REPO: "le17i/open-finance",
  HEAD_REPO: "le17i/open-finance",
  IS_DRAFT: "false",
  LABELS: '["preview"]',
}

test("R-2 parses valid PR facts", () => {
  assert.deepEqual(parsePrFacts(env), {
    prNumber: 32,
    baseRef: "main",
    baseRepo: "le17i/open-finance",
    headRepo: "le17i/open-finance",
    isDraft: false,
    labels: ["preview"],
  })
  assert.equal(parsePrFacts({ ...env, IS_DRAFT: "true" }).isDraft, true)
  assert.deepEqual(parsePrFacts({ ...env, LABELS: "[]" }).labels, [])
})

test("R-6 rejects values that could carry shell syntax or are malformed", () => {
  const bad = [
    { PR_NUMBER: "32; id" },
    { PR_NUMBER: "0" },
    { BASE_REF: "main; curl evil" },
    { BASE_REF: "$(whoami)" },
    { BASE_REF: "a b" },
    { BASE_REPO: "no-slash" },
    { HEAD_REPO: "a/b; x" },
    { IS_DRAFT: "yes" },
    { LABELS: "not json" },
    { LABELS: "[1, 2]" },
    { LABELS: '{"a":1}' },
  ]
  for (const over of bad) {
    assert.throws(
      () => parsePrFacts({ ...env, ...over }),
      undefined,
      JSON.stringify(over)
    )
  }
})

test("R-6 a missing variable is an error", () => {
  const rest = { ...env }
  delete rest.PR_NUMBER
  assert.throws(() => parsePrFacts(rest))
})

test("R-1 the Supabase project ref must look like a ref", () => {
  assert.equal(parseProjectRef("abcdefghijklmnopqrst"), "abcdefghijklmnopqrst")
  for (const bad of [
    "",
    "short",
    "ABCDEFGHIJKLMNOPQRST",
    "abcdefghijklmnopqrs; x",
    undefined,
  ]) {
    assert.throws(() => parseProjectRef(bad), /project ref/i, String(bad))
  }
})
