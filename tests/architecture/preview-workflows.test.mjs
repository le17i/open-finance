// Proves the preview workflows follow ADR-0004: R-1, R-4, R-6, R-12, R-13, R-14 and audit items S-1 to S-4, T-5.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { parse } from "yaml"

const load = (name) =>
  parse(
    readFileSync(
      new URL(`../../.github/workflows/${name}`, import.meta.url),
      "utf8"
    )
  )
const raw = (name) =>
  readFileSync(
    new URL(`../../.github/workflows/${name}`, import.meta.url),
    "utf8"
  )

const ci = load("ci.yml")
const preview = load("preview.yml")
const cleanup = load("preview-cleanup.yml")
const PREVIEW_FILES = ["ci.yml", "preview.yml", "preview-cleanup.yml"]
const previewWorkflows = {
  "preview.yml": preview,
  "preview-cleanup.yml": cleanup,
}

const steps = (wf) => Object.values(wf.jobs).flatMap((j) => j.steps ?? [])
const needsOf = (job) => [job.needs ?? []].flat()

test("S-1 no pull_request_target, workflow_run or secrets: inherit", () => {
  for (const file of PREVIEW_FILES) {
    const text = raw(file)
    assert.ok(!/pull_request_target/.test(text), `${file} pull_request_target`)
    assert.ok(!/workflow_run/.test(text), `${file} workflow_run`)
    assert.ok(!/secrets:\s*inherit/.test(text), `${file} secrets: inherit`)
  }
})

test("R-1 and S-4 only GitHub first-party actions or local workflows are used", () => {
  // In ci.yml only the preview jobs are in scope; the older CI jobs predate this ADR.
  const scoped = {
    "ci.yml": {
      jobs: {
        preview: ci.jobs.preview,
        "preview-gate": ci.jobs["preview-gate"],
      },
    },
    "preview.yml": preview,
    "preview-cleanup.yml": cleanup,
  }
  for (const [file, wf] of Object.entries(scoped)) {
    const uses = [
      ...Object.values(wf.jobs).map((j) => j.uses),
      ...steps(wf).map((s) => s.uses),
    ].filter(Boolean)
    for (const u of uses) {
      assert.ok(
        u.startsWith("./.github/workflows/") || u.startsWith("actions/"),
        `${file} uses ${u}`
      )
    }
  }
})

test("S-2 the preview workflows set permissions and never write-all", () => {
  for (const [file, wf] of Object.entries(previewWorkflows)) {
    assert.ok(wf.permissions, `${file} top-level permissions`)
    assert.ok(!/write-all/.test(raw(file)), file)
  }
  assert.equal(ci.permissions.contents, "read")
  assert.ok(ci.jobs.preview.permissions, "ci preview job permissions")
})

test("T-5 no event or head-ref value is interpolated into a shell command", () => {
  for (const file of PREVIEW_FILES) {
    for (const step of steps(load(file))) {
      if (!step.run) continue
      assert.ok(
        !/\$\{\{\s*(github\.event|github\.head_ref|github\.base_ref)/.test(
          step.run
        ),
        `${file}: ${step.run.slice(0, 60)}`
      )
    }
  }
})

test("R-6 secrets are only read in jobs that use the preview environment", () => {
  const allowed = new Set(["SUPABASE_ACCESS_TOKEN", "SUPABASE_PROJECT_REF"])
  for (const [file, wf] of Object.entries(previewWorkflows)) {
    for (const [id, job] of Object.entries(wf.jobs)) {
      const names = [
        ...JSON.stringify(job).matchAll(/secrets\.([A-Z0-9_]+)/g),
      ].map((m) => m[1])
      for (const n of names)
        assert.ok(allowed.has(n), `${file}/${id} reads secrets.${n}`)
      if (names.length > 0) {
        assert.equal(
          job.environment,
          "preview",
          `${file}/${id} needs environment: preview`
        )
      }
    }
  }
})

test("R-6 jobs with secrets never run for fork PRs", () => {
  const deploy = JSON.stringify(preview.jobs.deploy.if)
  assert.match(deploy, /needs\.decide\.outputs\.preview == 'true'/)
  const del = JSON.stringify(cleanup.jobs.delete.if)
  assert.match(del, /head\.repo\.full_name == github\.repository/)
})

test("R-12 CI also runs when a PR becomes ready for review or its labels change", () => {
  const types = ci.on.pull_request.types
  for (const t of [
    "opened",
    "synchronize",
    "reopened",
    "ready_for_review",
    "labeled",
    "unlabeled",
  ]) {
    assert.ok(types.includes(t), t)
  }
})

test("R-13 the preview job needs every CI job and only runs on pull requests", () => {
  const job = ci.jobs.preview
  assert.equal(job.uses, "./.github/workflows/preview.yml")
  for (const dep of ["check", "test"])
    assert.ok(needsOf(job).includes(dep), dep)
  assert.match(job.if, /github\.event_name == 'pull_request'/)
  assert.ok(preview.on.workflow_call !== undefined)
})

test("R-14 preview-gate always runs, depends on CI and the preview, and calls the gate script", () => {
  const gate = ci.jobs["preview-gate"]
  assert.ok(gate, "job preview-gate exists")
  assert.match(gate.if, /always\(\)/)
  for (const dep of ["check", "test", "preview"])
    assert.ok(needsOf(gate).includes(dep), dep)
  assert.ok(
    steps({ jobs: { gate } }).some((s) =>
      /scripts\/preview\/gate\.mjs/.test(s.run ?? "")
    )
  )
})

test("R-4 cleanup runs when a PR closes and on a daily schedule", () => {
  assert.ok(cleanup.on.pull_request.types.includes("closed"))
  assert.ok(
    Array.isArray(cleanup.on.schedule) && cleanup.on.schedule.length === 1
  )
  assert.ok(raw("preview-cleanup.yml").includes("cleanup.mjs delete"))
  assert.ok(raw("preview-cleanup.yml").includes("cleanup.mjs sweep"))
})

test("R-4 a preview is deleted when the policy turns false for a ready PR", () => {
  assert.match(preview.jobs.cleanup.if, /delete_existing == 'true'/)
  assert.equal(preview.jobs.cleanup.environment, "preview")
})

test("R-4 a failed cleanup never blocks the merge gate: the daily sweep is the backstop", () => {
  assert.equal(preview.jobs.cleanup["continue-on-error"], true)
})

test("R-2 deploys of one PR are serialized and never cancelled halfway", () => {
  for (const job of [
    preview.jobs.deploy,
    preview.jobs.cleanup,
    cleanup.jobs.delete,
  ]) {
    assert.match(job.concurrency.group, /preview-pr-/)
    assert.equal(
      job["cancel-in-progress"] ?? job.concurrency["cancel-in-progress"],
      false
    )
  }
})
