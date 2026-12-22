// Orphan and expired preview sweeper logic (ADR-0004, R-4).
import { PREVIEW_BRANCH } from "./branch-name.mjs"

/** Days a preview may live before the sweeper deletes it. */
export const TTL_DAYS = 14

/**
 * Picks the previews the sweeper must delete: those whose PR is not open
 * anymore and those older than the time to live. Other branches are never selected.
 * @param {object} input the current state
 * @param {{ name: string, createdAt: string }[]} input.branches project branches with ISO creation dates
 * @param {number[]} input.openPrs numbers of the open pull requests
 * @param {Date} input.now the current time
 * @returns {{ name: string, reason: "pr-closed" | "expired" }[]} branches to delete
 */
export function selectExpired({ branches, openPrs, now }) {
  const open = new Set(openPrs)
  const limit = now.getTime() - TTL_DAYS * 86_400_000
  const out = []
  for (const { name, createdAt } of branches) {
    const match = PREVIEW_BRANCH.exec(name)
    if (!match) continue
    if (!open.has(Number(match[1]))) {
      out.push({ name, reason: "pr-closed" })
    } else if (new Date(createdAt).getTime() < limit) {
      out.push({ name, reason: "expired" })
    }
  }
  return out
}
