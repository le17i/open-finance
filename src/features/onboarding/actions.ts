"use server"

import { createWorkspace, type CreatedWorkspace } from "@/features/workspaces"
import type { Result } from "@/lib/result"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { getSession } from "@/server/auth"

/**
 * Creates the signed-in user's workspace from the onboarding form.
 *
 * @param formData - The form; only `name` is read.
 * @returns The workspace id, or `unauthenticated` / `invalid_input` / `workspace_creation_failed`.
 */
export async function createWorkspaceAction(
  formData: FormData
): Promise<Result<CreatedWorkspace>> {
  const supabase = await createSupabaseServerClient()
  const session = await getSession({ supabase })
  if (!session.ok) return session
  // Only `name` is read: ids and roles in the form are never used (AC-1).
  return createWorkspace(session.data, { name: formData.get("name") })
}
