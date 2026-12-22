// R-11 (policy) and R-12 (ready for review only).
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  PreviewFactsSchema,
  PreviewPolicySchema,
  shouldPreview,
} from "./should-preview.mjs"

const base = {
  baseRef: "main",
  baseRepo: "le17i/open-finance",
  headRepo: "le17i/open-finance",
  isDraft: false,
  labels: [],
  changedFiles: ["src/features/wallets/service.ts"],
}
const decide = (over) => shouldPreview({ ...base, ...over })

test("R-11 feature and improvement PRs (base main, app paths) get a preview", () => {
  const d = decide({})
  assert.equal(d.preview, true)
  for (const file of [
    "src/app/page.tsx",
    "supabase/migrations/20261201_init.sql",
    "public/logo.svg",
    "package.json",
    "pnpm-lock.yaml",
    "next.config.ts",
    "drizzle.config.ts",
  ]) {
    assert.equal(decide({ changedFiles: [file] }).preview, true, file)
  }
})

test("R-11 phase PRs (base is a feature branch) get no preview", () => {
  const d = decide({ baseRef: "feat/spec-001-auth-workspaces" })
  assert.equal(d.preview, false)
  assert.equal(d.deleteExisting, true)
})

test("R-11 docs-only PRs get no preview", () => {
  const d = decide({ changedFiles: ["docs/adr/0004-x.md", "README.md"] })
  assert.equal(d.preview, false)
  assert.equal(d.deleteExisting, true)
})

test("R-11 the preview label forces a preview, no-preview blocks it", () => {
  assert.equal(decide({ baseRef: "feat/x", labels: ["preview"] }).preview, true)
  assert.equal(
    decide({ changedFiles: ["docs/a.md"], labels: ["preview"] }).preview,
    true
  )
  const blocked = decide({ labels: ["no-preview"] })
  assert.equal(blocked.preview, false)
  assert.equal(blocked.deleteExisting, true)
  assert.equal(decide({ labels: ["preview", "no-preview"] }).preview, false)
})

test("R-11 fork PRs never get a preview and have nothing to delete", () => {
  const d = decide({ headRepo: "someone/open-finance", labels: ["preview"] })
  assert.equal(d.preview, false)
  assert.equal(d.deleteExisting, false)
})

test("R-12 draft PRs are not created or updated, and an existing preview is kept", () => {
  const d = decide({ isDraft: true })
  assert.equal(d.preview, false)
  assert.equal(d.deleteExisting, false)
  assert.equal(decide({ isDraft: true, labels: ["preview"] }).preview, false)
})

test("R-11 every decision carries a reason", () => {
  for (const over of [
    {},
    { baseRef: "feat/x" },
    { isDraft: true },
    { headRepo: "a/b" },
    { labels: ["no-preview"] },
  ]) {
    assert.equal(typeof decide(over).reason, "string")
    assert.notEqual(decide(over).reason, "")
  }
})

test("R-12 a draft that also carries no-preview still leaves an existing preview alone", () => {
  const d = decide({ isDraft: true, labels: ["no-preview"] })
  assert.equal(d.preview, false)
  assert.equal(d.deleteExisting, false)
})

test("R-11 a malformed fact is a no with the validation message, never a throw", () => {
  for (const over of [
    { baseRef: "" },
    { baseRef: undefined },
    { baseRepo: "no-slash" },
    { headRepo: 42 },
    { isDraft: "false" },
    { labels: "preview" },
    { labels: [1] },
    { changedFiles: "src/a.ts" },
    { changedFiles: [null] },
    { defaultBranch: "" },
  ]) {
    const d = decide(over)
    assert.equal(d.preview, false, JSON.stringify(over))
    assert.equal(d.deleteExisting, false, JSON.stringify(over))
    assert.ok(d.reason.length > 0, JSON.stringify(over))
  }
})

test("R-11 the rules live in the schema: the first failing rule gives the reason", () => {
  const verdict = PreviewPolicySchema.safeParse({
    ...base,
    defaultBranch: "main",
    baseRef: "feat/x",
    changedFiles: ["docs/a.md"],
  })
  assert.equal(verdict.success, false)
  assert.equal(verdict.error.issues.length, 1)
  assert.match(verdict.error.issues.at(-1).message, /base is feat\/x/)
  assert.equal(
    PreviewPolicySchema.safeParse({ ...base, defaultBranch: "main" }).success,
    true
  )
})

test("R-11 every field of the input schema has a definition", () => {
  const shape = PreviewFactsSchema.shape
  assert.deepEqual(Object.keys(shape).sort(), [
    "baseRef",
    "baseRepo",
    "changedFiles",
    "defaultBranch",
    "headRepo",
    "isDraft",
    "labels",
  ])
  for (const [name, field] of Object.entries(shape)) {
    assert.ok(field.description && field.description.length > 10, name)
  }
})
