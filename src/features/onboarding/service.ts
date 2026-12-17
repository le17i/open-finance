import "server-only"
import { getMembership, type Session } from "@/features/workspaces"
import type { OnboardingStep } from "./schemas"

/**
 * Decides where a signed-in user goes next.
 *
 * @param session - The verified caller.
 * @returns `"workspace"` while the user has no membership, otherwise `"done"`.
 */
export async function getNextStep(session: Session): Promise<OnboardingStep> {
  const membership = await getMembership(session)
  return membership ? "done" : "workspace"
}
