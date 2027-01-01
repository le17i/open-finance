// Supabase preview branch operations through the CLI (ADR-0004, R-1 to R-5).
// Every call is a fixed argument list (no shell). Authentication is the
// SUPABASE_ACCESS_TOKEN environment variable; the parent project is --remote=<ref>.
// JSON field names are as documented for the CLI and are confirmed in the phase 1 spike.
import { execFileSync } from "node:child_process"
import { parseProjectRef } from "./config.mjs"
import { PREVIEW_BRANCH, previewBranchName } from "./branch-name.mjs"

/**
 * Runs the Supabase CLI installed in the repository and returns its stdout.
 * @param {string[]} args arguments after `supabase`
 * @returns {string} standard output
 */
export function supabaseRunner(args) {
  return execFileSync("pnpm", ["exec", "supabase", ...args], {
    encoding: "utf8",
    env: process.env,
  })
}

/**
 * Lists the branches of the parent project.
 * @param {object} input the call
 * @param {(args: string[]) => string} input.run CLI runner
 * @param {string} input.projectRef parent project ref
 * @returns {{ name: string, createdAt: string }[]} branches with their creation time
 */
export function listBranches({ run, projectRef }) {
  const ref = parseProjectRef(projectRef)
  const rows = JSON.parse(
    run(["branches", "list", `--remote=${ref}`, "-o", "json"])
  )
  return rows.map((row) => ({ name: row.name, createdAt: row.created_at }))
}

/**
 * Creates the preview branch of a PR: never persistent, never with data.
 * @param {object} input the call
 * @param {(args: string[]) => string} input.run CLI runner
 * @param {string} input.projectRef parent project ref
 * @param {number | string} input.prNumber pull request number
 * @returns {string} CLI output
 */
export function createBranch({ run, projectRef, prNumber }) {
  const ref = parseProjectRef(projectRef)
  const name = previewBranchName(prNumber)
  return run(["branches", "create", name, `--remote=${ref}`, "--yes"])
}

/**
 * Deletes a preview branch. Only `pr-<number>` names are accepted.
 * @param {object} input the call
 * @param {(args: string[]) => string} input.run CLI runner
 * @param {string} input.projectRef parent project ref
 * @param {string} input.name branch name
 * @returns {string} CLI output
 * @throws {Error} when the name is not a preview branch
 */
export function deleteBranch({ run, projectRef, name }) {
  const ref = parseProjectRef(projectRef)
  if (!PREVIEW_BRANCH.test(name)) {
    throw new Error(`Refusing to delete "${name}": not a preview branch`)
  }
  return run(["branches", "delete", name, `--remote=${ref}`, "--yes"])
}

/**
 * Reads the details (status, URLs, keys) of a preview branch.
 * @param {object} input the call
 * @param {(args: string[]) => string} input.run CLI runner
 * @param {string} input.projectRef parent project ref
 * @param {string} input.name branch name
 * @returns {Record<string, string>} branch details as returned by the CLI
 */
export function getBranch({ run, projectRef, name }) {
  const ref = parseProjectRef(projectRef)
  if (!PREVIEW_BRANCH.test(name))
    throw new Error(`Not a preview branch: ${name}`)
  return JSON.parse(
    run(["branches", "get", name, `--remote=${ref}`, "-o", "json"])
  )
}
