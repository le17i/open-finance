// Preview policy (ADR-0004, R-11 and R-12): which PRs get a preview.
import { z } from "zod"

const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/

/** The facts the policy reads, one definition per field. */
export const PreviewFactsSchema = z.object({
  baseRef: z
    .string()
    .min(1)
    .describe("Branch the PR targets, for example `main` or a feature branch."),
  baseRepo: z
    .string()
    .regex(REPO)
    .describe("`owner/name` of the repository the PR targets."),
  headRepo: z
    .string()
    .regex(REPO)
    .describe(
      "`owner/name` of the repository holding the PR branch; differs from baseRepo for forks."
    ),
  isDraft: z
    .boolean()
    .describe(
      "True while the PR is a draft; drafts never create, update or delete a preview."
    ),
  labels: z
    .array(z.string())
    .describe(
      "Names of the labels on the PR; `preview` forces a preview and `no-preview` blocks it."
    ),
  changedFiles: z
    .array(z.string())
    .describe(
      "Repository-relative paths the PR changes; only app and database paths trigger a preview."
    ),
  defaultBranch: z
    .string()
    .min(1)
    .default("main")
    .describe("Branch that feature and improvement PRs target."),
})

/** Paths that change the running app or its database. */
const APP_PATHS = [
  /^src\//,
  /^supabase\//,
  /^public\//,
  /^package\.json$/,
  /^pnpm-lock\.yaml$/,
  /^next\.config\.[cm]?[jt]s$/,
  /^tsconfig\.json$/,
  /^drizzle\.config\.[cm]?[jt]s$/,
  /^postcss\.config\.[cm]?[jt]s$/,
  /^components\.json$/,
]

/**
 * Decides whether a pull request gets a preview.
 * Order: fork, draft, `no-preview`, `preview`, base branch, changed paths.
 * `deleteExisting` tells the workflow to remove a preview that already exists:
 * true when the policy turned false for a ready PR, false for drafts (R-12,
 * the preview is left as it is) and for forks (nothing was ever created).
 * @param {object} input the facts about the PR
 * @param {string} input.baseRef branch the PR targets
 * @param {string} input.baseRepo `owner/name` of the repository
 * @param {string} input.headRepo `owner/name` the PR branch lives in
 * @param {boolean} input.isDraft whether the PR is a draft
 * @param {string[]} input.labels label names on the PR
 * @param {string[]} input.changedFiles paths changed by the PR
 * @param {string} [input.defaultBranch] branch that feature and improvement PRs target
 * @returns {{ preview: boolean, deleteExisting: boolean, reason: string }} the decision
 * @throws {Error} when a fact is missing or malformed (see `PreviewFactsSchema`)
 */
export function shouldPreview(input) {
  const {
    baseRef,
    baseRepo,
    headRepo,
    isDraft,
    labels,
    changedFiles,
    defaultBranch,
  } = PreviewFactsSchema.parse(input)
  if (headRepo !== baseRepo) {
    return no("fork PR: secrets are never exposed to forks", false)
  }
  if (isDraft) {
    return no("draft PR: previews only follow PRs ready for review", false)
  }
  if (labels.includes("no-preview")) {
    return no("the no-preview label blocks the preview", true)
  }
  if (labels.includes("preview")) {
    return { preview: true, deleteExisting: false, reason: "preview label" }
  }
  if (baseRef !== defaultBranch) {
    return no(
      `base is ${baseRef}, not ${defaultBranch}: the feature PR previews the integrated result`,
      true
    )
  }
  if (!changedFiles.some((file) => APP_PATHS.some((re) => re.test(file)))) {
    return no("no app or database paths changed", true)
  }
  return {
    preview: true,
    deleteExisting: false,
    reason: `base is ${defaultBranch} and app paths changed`,
  }
}

/**
 * Builds a negative decision.
 * @param {string} reason why there is no preview
 * @param {boolean} deleteExisting whether an existing preview should be removed
 * @returns {{ preview: boolean, deleteExisting: boolean, reason: string }} the decision
 */
function no(reason, deleteExisting) {
  return { preview: false, deleteExisting, reason }
}
