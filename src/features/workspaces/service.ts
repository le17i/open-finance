import "server-only"
import { err, ok, type Result } from "@/lib/result"
import type { UserTx } from "@/server/db/with-user-db"
import {
  findOldestMembership,
  findWorkspaceContext,
  insertWorkspaceForUser,
} from "./queries"
import { can } from "./rules"
import {
  createWorkspaceSchema,
  permissionSchema,
  type CreatedWorkspace,
  type Membership,
  type WorkspaceContext,
} from "./schemas"

/** Runs work in one transaction under RLS as the session's user. */
export type SessionDb = <T>(fn: (tx: UserTx) => Promise<T>) => Promise<T>

/** The verified caller before a membership is known. */
export type Session = { userId: string; displayName?: string; db: SessionDb }

/** The session plus the workspace and member the caller acts as. */
export type Ctx = Session &
  Pick<WorkspaceContext, "workspaceId" | "memberId" | "role">

/**
 * Creates the user's workspace and makes them its owner, or returns the existing one.
 *
 * @param session - The verified caller; the user is never taken from input.
 * @param input - The workspace name, validated with `createWorkspaceSchema`.
 * @returns The workspace id and whether this call created it, or `invalid_input` / `workspace_creation_failed`.
 */
export async function createWorkspace(
  session: Session,
  input: unknown
): Promise<Result<CreatedWorkspace>> {
  const parsed = createWorkspaceSchema.safeParse(input)
  if (!parsed.success) return err("invalid_input", "Invalid workspace name.")
  try {
    const data = await session.db((tx) =>
      insertWorkspaceForUser(tx, parsed.data.name)
    )
    return ok(data)
  } catch {
    // Details stay out of the result; the transaction already rolled back.
    return err("workspace_creation_failed", "Could not create the workspace.")
  }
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
 * Stub: implemented in Phase 3 (ADR-0001).
 *
 * @param session - The verified caller.
 * @returns The `Ctx`, or `no_membership` when the user has no workspace.
 */
export async function getCtx(session: Session): Promise<Result<Ctx>> {
  void session
  throw new Error("not implemented")
}
