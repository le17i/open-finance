import "server-only"
import { and, asc, eq, sql } from "drizzle-orm"
import { workspaceMembers, workspaces } from "@/db/schema/workspaces"
import type { UserTx } from "@/server/db/with-user-db"
import type { Role } from "./schemas"

/** A membership row as the service needs it. */
export type MembershipRow = { id: string; workspaceId: string; role: Role }

/** A workspace and the caller's membership in it. */
export type WorkspaceContextRow = {
  workspaceId: string
  workspaceName: string
  memberId: string
  role: Role
}

/**
 * Calls the `create_workspace` database function for the signed-in user (idempotent, serialised per user).
 *
 * @param tx - Transaction handle under RLS.
 * @param name - Already validated workspace name.
 * @returns The workspace id and whether it was created by this call.
 */
export async function insertWorkspaceForUser(
  tx: UserTx,
  name: string
): Promise<{ workspaceId: string; created: boolean }> {
  const rows = await tx.execute<{ workspace_id: string; created: boolean }>(
    sql`select workspace_id, created from public.create_workspace(${name})`
  )
  const row = rows[0]
  if (!row) throw new Error("create_workspace returned no row")
  return { workspaceId: row.workspace_id, created: row.created }
}

/**
 * Finds the user's membership, the oldest one when there are several (BR-3).
 *
 * @param tx - Transaction handle under RLS.
 * @param userId - The authenticated user's id.
 * @returns The membership or `null`.
 */
export async function findOldestMembership(
  tx: UserTx,
  userId: string
): Promise<MembershipRow | null> {
  const [row] = await tx
    .select({
      id: workspaceMembers.id,
      workspaceId: workspaceMembers.workspaceId,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .where(eq(workspaceMembers.userId, userId))
    .orderBy(asc(workspaceMembers.createdAt), asc(workspaceMembers.id))
    .limit(1)
  return row ?? null
}

/**
 * Reads the workspace and the caller's own membership, scoped to the caller's ids.
 *
 * @param tx - Transaction handle under RLS.
 * @param scope - The caller's user, workspace and member ids from `ctx`.
 * @returns The context row or `null` when the caller is not that member.
 */
export async function findWorkspaceContext(
  tx: UserTx,
  scope: { userId: string; workspaceId: string; memberId: string }
): Promise<WorkspaceContextRow | null> {
  const [row] = await tx
    .select({
      workspaceId: workspaces.id,
      workspaceName: workspaces.name,
      memberId: workspaceMembers.id,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(
      and(
        eq(workspaceMembers.id, scope.memberId),
        eq(workspaceMembers.userId, scope.userId),
        eq(workspaceMembers.workspaceId, scope.workspaceId)
      )
    )
    .limit(1)
  return row ?? null
}
