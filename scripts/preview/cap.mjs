// Cost cap on concurrent previews (ADR-0004, R-5).
import { PREVIEW_BRANCH } from "./branch-name.mjs"

/** Most previews that may exist at the same time. */
export const MAX_PREVIEWS = 5

/**
 * Throws when creating `branch` would exceed the cap. Updating a branch that
 * already exists is always allowed, and branches that are not previews are not counted.
 * @param {object} input the current state
 * @param {string[]} input.existing names of all branches of the project
 * @param {string} input.branch preview branch about to be created or updated
 * @returns {void}
 * @throws {Error} when the cap is reached
 */
export function checkCap({ existing, branch }) {
  const previews = existing.filter((name) => PREVIEW_BRANCH.test(name))
  if (previews.includes(branch)) return
  if (previews.length >= MAX_PREVIEWS) {
    throw new Error(
      `Cannot create ${branch}: ${MAX_PREVIEWS} previews already exist (${previews.join(", ")}). Close a PR or delete a preview first.`
    )
  }
}
