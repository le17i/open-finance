"use server"

import type { CreatedWorkspace } from "@/features/workspaces"
import type { Result } from "@/lib/result"

/**
 * Creates the signed-in user's workspace from the onboarding form.
 *
 * @param formData - The form; only `name` is read.
 * @returns The workspace id, or `unauthenticated` / `invalid_input` / `workspace_creation_failed`.
 */
export async function createWorkspaceAction(
  formData: FormData
): Promise<Result<CreatedWorkspace>> {
  void formData
  throw new Error("not implemented")
}
