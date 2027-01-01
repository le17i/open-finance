#!/usr/bin/env node
// Workflow step: applies the preview policy to the current PR and writes step outputs.
// Env: PR_NUMBER, BASE_REF, BASE_REPO, HEAD_REPO, IS_DRAFT, LABELS (JSON), GH_TOKEN, GITHUB_OUTPUT.
import { execFileSync } from "node:child_process"
import { appendFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { parsePrFacts } from "./config.mjs"
import { shouldPreview } from "./should-preview.mjs"

/**
 * Formats a decision as `GITHUB_OUTPUT` lines. Newlines in the reason are
 * collapsed so a value can never add another output.
 * @param {{ preview: boolean, deleteExisting: boolean, reason: string }} decision the policy decision
 * @returns {string} `key=value` lines
 */
export function formatOutputs({ preview, deleteExisting, reason }) {
  const safeReason = reason.replace(/[\r\n]+/g, " ")
  return `preview=${preview}\ndelete_existing=${deleteExisting}\nreason=${safeReason}\n`
}

/**
 * Lists the files a PR changes, through the GitHub API with the job's token.
 * @param {string} repo `owner/name` of the base repository
 * @param {number} prNumber pull request number
 * @returns {string[]} changed file paths
 */
function changedFiles(repo, prNumber) {
  const out = execFileSync(
    "gh",
    [
      "api",
      `repos/${repo}/pulls/${prNumber}/files?per_page=100`,
      "--paginate",
      "--jq",
      ".[].filename",
    ],
    { encoding: "utf8" }
  )
  return out.split("\n").filter(Boolean)
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const facts = parsePrFacts(process.env)
  const decision = shouldPreview({
    ...facts,
    changedFiles: changedFiles(facts.baseRepo, facts.prNumber),
  })
  const text = formatOutputs(decision)
  console.log(text)
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, text)
}
