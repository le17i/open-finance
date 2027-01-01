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

const FIRST_FAILURE = { abort: true }
const hasLabel = (facts, name) => facts.labels.includes(name)

/**
 * The policy as rules over the validated facts. Facts are validated first (`pipe`), and the rules only run on valid facts. Each rule passes or fails with the
 * reason a PR gets no preview; the first failing rule stops the parse, so the last
 * issue is the answer. `params.deleteExisting` says whether an existing preview
 * is removed: false for forks and drafts (R-12), true when a ready PR stops qualifying.
 */
export const PreviewPolicySchema = PreviewFactsSchema.pipe(
  z
    .any()
    .refine((f) => f.headRepo === f.baseRepo, {
      ...FIRST_FAILURE,
      error: "fork PR: secrets are never exposed to forks",
      params: { deleteExisting: false },
    })
    .refine((f) => !f.isDraft, {
      ...FIRST_FAILURE,
      error: "draft PR: previews only follow PRs ready for review",
      params: { deleteExisting: false },
    })
    .refine((f) => !hasLabel(f, "no-preview"), {
      ...FIRST_FAILURE,
      error: "the no-preview label blocks the preview",
      params: { deleteExisting: true },
    })
    .refine((f) => hasLabel(f, "preview") || f.baseRef === f.defaultBranch, {
      ...FIRST_FAILURE,
      error: ({ input }) =>
        `base is ${input.baseRef}, not ${input.defaultBranch}: the feature PR previews the integrated result`,
      params: { deleteExisting: true },
    })
    .refine(
      (f) =>
        hasLabel(f, "preview") ||
        f.changedFiles.some((file) => APP_PATHS.some((re) => re.test(file))),
      {
        ...FIRST_FAILURE,
        error: "no app or database paths changed",
        params: { deleteExisting: true },
      }
    )
)

/**
 * Decides whether a pull request gets a preview.
 * Validates the facts and the rules with `PreviewPolicySchema` (order: fork, draft, `no-preview`, `preview`, base branch, changed paths); a malformed fact is also a no, with the validation message.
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
 */
export function shouldPreview(input) {
  const result = PreviewPolicySchema.safeParse(input)
  if (!result.success) {
    const issue = result.error.issues.at(-1)
    return no(issue.message, issue.params?.deleteExisting ?? false)
  }
  const { labels, defaultBranch } = result.data
  return {
    preview: true,
    deleteExisting: false,
    reason: labels.includes("preview")
      ? "preview label"
      : `base is ${defaultBranch} and app paths changed`,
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
