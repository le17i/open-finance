"use server"

import { err, type Result } from "@/lib/result"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { getSession } from "@/server/auth"
import { createLogger, incrementCounter } from "@/server/observability"
import type { WorkspaceSettings } from "./schemas"
import { getCtx, updateDefaultCurrency } from "./service"

const log = createLogger("workspaces.actions")
const GENERIC_FAILURE = "Could not update the workspace currency."

/**
 * Changes the default currency of the signed-in member's workspace (ADR-0003, Phase 2).
 *
 * @param input - `{ currency }` only; any other key, such as `workspaceId`, is `invalid_input` (AC-12).
 * @returns The new settings, or `unauthenticated` / `no_membership` / `invalid_input` / `forbidden`, or
 * `internal_error` when the database fails (no error text).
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
  let ctx: Awaited<ReturnType<typeof getCtx>>
  try {
    ctx = await getCtx(session.data)
  } catch {
    // The service never ran, so nothing else reports this: one fixed-code log and one count.
    incrementCounter("workspace_currency_update_total", { outcome: "failed" })
    log.error({
      action: "workspaces.default_currency.failed",
      actor: { type: "user", id: session.data.userId },
      message: "Default currency change failed.",
      data: { code: "internal_error" },
    })
    return err("internal_error", GENERIC_FAILURE)
  }
  if (!ctx.ok) return ctx
  try {
    // The workspace comes from ctx; the service validates the input strictly.
    return await updateDefaultCurrency(ctx.data, input)
  } catch {
    // The service already logged and counted this failure; the caller gets a fixed, generic result.
    return err("internal_error", GENERIC_FAILURE)
  }
}
