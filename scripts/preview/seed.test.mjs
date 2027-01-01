// R-3: previews hold test-only data. No real email address ever enters a seed.
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { test } from "node:test"
import { findNonTestEmails, PREVIEW_TEST_USERS } from "./seed-users.mjs"

test("R-3 every preview test user has an example.test address", () => {
  assert.ok(PREVIEW_TEST_USERS.length >= 2)
  for (const user of PREVIEW_TEST_USERS) {
    assert.match(user.email, /^[a-z0-9.+-]+@example\.test$/)
  }
})

test("R-3 findNonTestEmails flags real-looking addresses only", () => {
  assert.deepEqual(findNonTestEmails("a@example.test, b@example.test"), [])
  assert.deepEqual(findNonTestEmails("x@gmail.com and y@example.test"), [
    "x@gmail.com",
  ])
  assert.deepEqual(findNonTestEmails("no email here"), [])
})

test("R-3 the reserved domain is matched case-insensitively", () => {
  assert.deepEqual(findNonTestEmails("a@EXAMPLE.TEST, B@Example.Test"), [])
})

test("R-3 supabase/seed.sql, when present, has only example.test addresses", () => {
  const file = new URL("../../supabase/seed.sql", import.meta.url)
  if (!existsSync(file)) return
  assert.deepEqual(findNonTestEmails(readFileSync(file, "utf8")), [])
})
