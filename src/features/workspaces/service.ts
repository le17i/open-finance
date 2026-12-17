import "server-only"
import { DEFAULT_CURRENCY, type CurrencyCode } from "@/lib/money"
import { err, ok, type Result } from "@/lib/result"
import type { UserTx } from "@/server/db/with-user-db"
import {
  createLogger,
  incrementCounter,
  recordDuration,
  withSpan,
} from "@/server/observability"
import {
  findOldestMembership,
  findOldestMembershipWithCurrency,
  findWorkspaceContext,
  findWorkspaceSettings,
  insertWorkspaceForUser,
} from "./queries"
import { can } from "./rules"
import {
  createWorkspaceSchema,
  permissionSchema,
  type CreatedWorkspace,
  type Membership,
  type WorkspaceContext,
  type WorkspaceSettings,
} from "./schemas"

/** Runs work in one transaction under RLS as the session's user. */
export type SessionDb = <T>(fn: (tx: UserTx) => Promise<T>) => Promise<T>

/** The verified caller before a membership is known. */
export type Session = {
  userId: string
  displayName?: string
  /** The OAuth client of an MCP session; absent for a web session. */
  clientId?: string
  db: SessionDb
}

const log = createLogger("workspaces.service")

/**
 * The session plus the workspace and member the caller acts as, and the workspace's
 * default currency (ADR-0003, AC-11). Features read the currency from here, never from input.
 */
export type Ctx = Session &
  Pick<WorkspaceContext, "workspaceId" | "memberId" | "role"> & {
    defaultCurrency: CurrencyCode
  }

/**
 * Creates the user's workspace and makes them its owner, or returns the existing one.
 *
 * @param session - The verified caller; the user is never taken from input.
 * @param input - The workspace name and optional default currency, validated with `createWorkspaceSchema`.
 * @returns The workspace id and whether this call created it, or `invalid_input` / `workspace_creation_failed`.
 */
export async function createWorkspace(
  session: Session,
  input: unknown
): Promise<Result<CreatedWorkspace>> {
  const parsed = createWorkspaceSchema.safeParse(input)
  if (!parsed.success) return err("invalid_input", "Invalid workspace input.")
  const { name, currency } = parsed.data
  const actor = { type: "user", id: session.userId } as const
  const started = performance.now()
  return withSpan("workspaces.create_workspace", {}, async (span) => {
    const finish = (outcome: "created" | "reused" | "failed") => {
      span.setAttributes({ outcome })
      incrementCounter("workspace_create_total", { outcome })
      recordDuration(
        "workspace_create_duration_ms",
        performance.now() - started,
        {
          outcome,
        }
      )
    }
    try {
      const data = await session.db((tx) =>
        insertWorkspaceForUser(tx, name, currency)
      )
      const outcome = data.created ? "created" : "reused"
      finish(outcome)
      if (data.created) {
        // The stored currency: the requested one, or the database default.
        const stored = currency ?? DEFAULT_CURRENCY
        incrementCounter("workspaces_created_total", { currency: stored })
        log.info({
          action: "workspaces.workspace.created",
          actor,
          message: "Workspace created.",
          data: { workspaceId: data.workspaceId, outcome, currency: stored },
        })
      } else {
        log.info({
          action: "workspaces.workspace.reused",
          actor,
          message: "Workspace already existed.",
          data: { workspaceId: data.workspaceId, outcome },
        })
      }
      return ok(data)
    } catch {
      // Details stay out of the result and the signals; the transaction already rolled back.
      finish("failed")
      log.error({
        action: "workspaces.workspace.failed",
        actor,
        message: "Workspace creation failed.",
        data: { code: "workspace_creation_failed", outcome: "failed" },
      })
      return err("workspace_creation_failed", "Could not create the workspace.")
    }
  })
}

/**
 * Finds the user's membership; the oldest one when there are several (BR-3).
 *
 * @param session - The verified caller.
 * @returns The membership id, workspace id and role, or `null` when there is none.
 */
export async function getMembership(
  session: Session
): Promise<Membership | null> {
  return session.db((tx) => findOldestMembership(tx, session.userId))
}

/**
 * Describes the workspace the caller acts in, with the permissions of their role.
 *
 * @param ctx - The caller's context; every lookup is scoped to its ids.
 * @returns The workspace context.
 * @throws When the caller is not that member of that workspace.
 */
export async function getWorkspaceContext(ctx: Ctx): Promise<WorkspaceContext> {
  const row = await ctx.db((tx) =>
    findWorkspaceContext(tx, {
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      memberId: ctx.memberId,
    })
  )
  if (!row) throw new Error("Workspace context not found")
  return {
    ...row,
    permissions: permissionSchema.options.filter((p) => can(row.role, p)),
  }
}

/**
 * Reads the settings of the caller's workspace (ADR-0003, AC-10); every role may read them.
 *
 * @param ctx - The caller's context; only `ctx.workspaceId` is read, under RLS.
 * @returns The workspace settings, read from the database on every call.
 * @throws When the caller is not a member of that workspace.
 */
export async function getWorkspaceSettings(
  ctx: Ctx
): Promise<WorkspaceSettings> {
  const row = await ctx.db((tx) => findWorkspaceSettings(tx, ctx.workspaceId))
  if (!row) throw new Error("Workspace settings not found")
  return row
}

/**
 * Builds the caller's `Ctx`: the session plus the membership and the workspace's default
 * currency, read from the database in one query on every call (BR-5, ADR-0003 AC-11).
 *
 * @param session - The verified caller; any workspace, role or currency keys on it are overwritten.
 * @returns The `Ctx`, or `no_membership` when the user has no workspace.
 */
export async function getCtx(session: Session): Promise<Result<Ctx>> {
  return withSpan("auth.get_ctx", {}, async (span) => {
    const membership = await session.db((tx) =>
      findOldestMembershipWithCurrency(tx, session.userId)
    )
    if (!membership) {
      const channel = session.clientId ? "mcp" : "web"
      span.setAttributes({ code: "no_membership", channel })
      log.warn({
        action: "auth.ctx.rejected",
        actor: { type: "user", id: session.userId },
        message: "Request rejected: the user has no workspace.",
        data: { code: "no_membership", channel },
      })
      incrementCounter("auth_ctx_rejected_total", {
        code: "no_membership",
        channel,
      })
      return err("no_membership", "You do not belong to a workspace.")
    }
    // Spread first so a hostile key on the input can never win (AC-10).
    return ok({
      ...session,
      userId: session.userId,
      workspaceId: membership.workspaceId,
      memberId: membership.id,
      role: membership.role,
      defaultCurrency: membership.defaultCurrency,
    })
  })
}
