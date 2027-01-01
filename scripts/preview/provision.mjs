#!/usr/bin/env node
// Workflow step: create or reuse the preview branch of a PR and wait until it is usable (ADR-0004, R-1, R-2, R-5).
// Env: PR_NUMBER, SUPABASE_PROJECT_REF, SUPABASE_ACCESS_TOKEN.
// Status names follow the Supabase branch API and are confirmed by the phase 1 spike.
import { pathToFileURL } from "node:url"
import {
  createBranch,
  getBranch,
  listBranches,
  supabaseRunner,
} from "./branches.mjs"
import { previewBranchName } from "./branch-name.mjs"
import { checkCap } from "./cap.mjs"
import { parseProjectRef } from "./config.mjs"

const READY = new Set([
  "ACTIVE_HEALTHY",
  "MIGRATIONS_PASSED",
  "FUNCTIONS_DEPLOYED",
])

/**
 * Creates the PR's preview branch when missing, then waits until it is ready.
 * Migrations from `supabase/migrations` are applied by Supabase while the branch is created.
 * @param {object} input the call
 * @param {(args: string[]) => string} input.run CLI runner
 * @param {string} input.projectRef parent project ref
 * @param {number | string} input.prNumber pull request number
 * @param {(ms: number) => Promise<void>} [input.sleep] waits between polls
 * @param {() => number} [input.now] clock in milliseconds
 * @param {number} [input.timeoutMs] longest wait for a healthy branch
 * @param {number} [input.intervalMs] time between polls
 * @returns {Promise<{ name: string, created: boolean, details: Record<string, string> }>} the branch
 * @throws {Error} when the cap is reached, the branch fails or the wait times out
 */
export async function provision({
  run,
  projectRef,
  prNumber,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = Date.now,
  timeoutMs = 600_000,
  intervalMs = 10_000,
}) {
  const name = previewBranchName(prNumber)
  const existing = listBranches({ run, projectRef }).map((b) => b.name)
  checkCap({ existing, branch: name })
  const created = !existing.includes(name)
  if (created) createBranch({ run, projectRef, prNumber })

  const deadline = now() + timeoutMs
  for (;;) {
    const details = getBranch({ run, projectRef, name })
    if (READY.has(details.status)) return { name, created, details }
    if (String(details.status).endsWith("_FAILED")) {
      throw new Error(`Preview branch ${name} failed: ${details.status}`)
    }
    if (now() > deadline) {
      throw new Error(
        `Preview branch ${name} timed out in status ${details.status}`
      )
    }
    await sleep(intervalMs)
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const result = await provision({
    run: supabaseRunner,
    projectRef: parseProjectRef(process.env.SUPABASE_PROJECT_REF),
    prNumber: process.env.PR_NUMBER,
  })
  // Only the name and whether it was created are printed: details can hold keys.
  console.log(`branch=${result.name} created=${result.created}`)
}
