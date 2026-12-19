"use server"

import type { Result } from "@/lib/result"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { getSession } from "@/server/auth"
import { incrementCounter } from "@/server/observability"
import type { WorkspaceSettings } from "./schemas"
import { getCtx, updateDefaultCurrency } from "./service"

/**
 * Changes the default currency of the signed-in member's workspace (ADR-0003, Phase 2).
 *
 * @param input - `{ currency }` only; any other key, such as `workspaceId`, is `invalid_input` (AC-12).
 * @returns The new settings, or `unauthenticated` / `no_membership` / `invalid_input` / `forbidden`.
 */
export async function updateDefaultCurrencyAction(
  input: unknown
): Promise<Result<WorkspaceSettings>> {
  const supabase = await createSupabaseServerClient()
  const session = await getSession({ supabase })
  if (!session.ok) {
    incrementCounter("workspace_currency_update_total", {
      outcome: "unauthenticated",
    })
    return session
  }
  const ctx = await getCtx(session.data)
  if (!ctx.ok) return ctx
  // The workspace comes from ctx; the service validates the input strictly.
  return updateDefaultCurrency(ctx.data, input)
}
