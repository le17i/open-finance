#!/usr/bin/env node
// Workflow steps: delete a PR's preview, or sweep orphaned and expired previews (ADR-0004, R-4).
// Env: SUPABASE_PROJECT_REF, SUPABASE_ACCESS_TOKEN, and PR_NUMBER (delete) or OPEN_PRS (sweep, JSON array of numbers).
import { pathToFileURL } from "node:url"
import { z } from "zod"
import { deleteBranch, listBranches, supabaseRunner } from "./branches.mjs"
import { previewBranchName } from "./branch-name.mjs"
import { parseProjectRef } from "./config.mjs"
import { selectExpired } from "./sweep.mjs"

/**
 * Deletes the preview branch of a PR. Deleting a branch that does not exist is a success.
 * @param {object} input the call
 * @param {(args: string[]) => string} input.run CLI runner
 * @param {string} input.projectRef parent project ref
 * @param {number | string} input.prNumber pull request number
 * @returns {boolean} true when a branch was deleted, false when there was none
 */
export function deletePreview({ run, projectRef, prNumber }) {
  const name = previewBranchName(prNumber)
  const exists = listBranches({ run, projectRef }).some((b) => b.name === name)
  if (exists) deleteBranch({ run, projectRef, name })
  return exists
}

/**
 * Deletes previews whose PR is not open anymore and previews past their time to live.
 * @param {object} input the call
 * @param {(args: string[]) => string} input.run CLI runner
 * @param {string} input.projectRef parent project ref
 * @param {number[]} input.openPrs numbers of the open pull requests
 * @param {Date} input.now the current time
 * @returns {{ name: string, reason: string }[]} the branches that were deleted
 */
export function sweepPreviews({ run, projectRef, openPrs, now }) {
  const branches = listBranches({ run, projectRef })
  const expired = selectExpired({ branches, openPrs, now })
  for (const { name } of expired) deleteBranch({ run, projectRef, name })
  return expired
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const projectRef = parseProjectRef(process.env.SUPABASE_PROJECT_REF)
  const mode = process.argv[2]
  if (mode === "delete") {
    const done = deletePreview({
      run: supabaseRunner,
      projectRef,
      prNumber: process.env.PR_NUMBER,
    })
    console.log(done ? "deleted preview" : "no preview to delete")
  } else if (mode === "sweep") {
    const openPrs = z
      .array(z.number().int().positive())
      .parse(JSON.parse(process.env.OPEN_PRS ?? ""))
    const out = sweepPreviews({
      run: supabaseRunner,
      projectRef,
      openPrs,
      now: new Date(),
    })
    for (const { name, reason } of out)
      console.log(`deleted ${name} (${reason})`)
    if (out.length === 0) console.log("nothing to sweep")
  } else {
    console.error("Usage: cleanup.mjs delete|sweep")
    process.exit(2)
  }
}
