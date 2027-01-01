// Validated workflow input (ADR-0004 section 4.2, R-2 and R-6). Nothing from a PR reaches a shell unchecked.
import { z } from "zod"

const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const GIT_REF = /^[A-Za-z0-9._/-]+$/

const bool = z.enum(["true", "false"]).transform((v) => v === "true")
const jsonStrings = z.string().transform((text, ctx) => {
  try {
    return z.array(z.string()).parse(JSON.parse(text))
  } catch {
    ctx.addIssue({
      code: "custom",
      message: "expected a JSON array of strings",
    })
    return z.NEVER
  }
})

const PrFacts = z.object({
  PR_NUMBER: z
    .string()
    .regex(/^[1-9][0-9]*$/)
    .transform(Number),
  BASE_REF: z.string().max(255).regex(GIT_REF),
  BASE_REPO: z.string().regex(REPO),
  HEAD_REPO: z.string().regex(REPO),
  IS_DRAFT: bool,
  LABELS: jsonStrings,
})

/**
 * Parses the pull request facts the workflow passes in environment variables.
 * @param {Record<string, string | undefined>} env variables PR_NUMBER, BASE_REF, BASE_REPO, HEAD_REPO, IS_DRAFT, LABELS
 * @returns {{ prNumber: number, baseRef: string, baseRepo: string, headRepo: string, isDraft: boolean, labels: string[] }} validated facts
 * @throws {Error} when a variable is missing or malformed
 */
export function parsePrFacts(env) {
  const v = PrFacts.parse(env)
  return {
    prNumber: v.PR_NUMBER,
    baseRef: v.BASE_REF,
    baseRepo: v.BASE_REPO,
    headRepo: v.HEAD_REPO,
    isDraft: v.IS_DRAFT,
    labels: v.LABELS,
  }
}

/**
 * Validates the Supabase parent project ref (20 lowercase letters).
 * @param {string | undefined} value the ref from a GitHub secret
 * @returns {string} the same ref
 * @throws {Error} when it does not look like a project ref
 */
export function parseProjectRef(value) {
  if (typeof value !== "string" || !/^[a-z]{20}$/.test(value)) {
    throw new Error("Invalid Supabase project ref")
  }
  return value
}
