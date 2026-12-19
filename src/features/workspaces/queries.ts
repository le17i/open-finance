import "server-only"
import { and, asc, eq, sql } from "drizzle-orm"
import { workspaceMembers, workspaces } from "@/db/schema/workspaces"
import type { UserTx } from "@/server/db/with-user-db"
import type { CurrencyCode } from "@/lib/money"
import type {
  CreatedWorkspace,
  CtxMembership,
  Membership,
  WorkspaceContext,
  WorkspaceSettings,
} from "./schemas"

/**
 * Calls the `create_workspace` database function for the signed-in user (idempotent, serialised per user).
 *
 * @param tx - Transaction handle under RLS.
 * @param name - Already validated workspace name.
 * @param currency - Already validated default currency; `undefined` lets the database use BRL.
 * @returns The workspace id and whether it was created by this call.
 */
export async function insertWorkspaceForUser(
  tx: UserTx,
  name: string,
  currency?: CurrencyCode
): Promise<CreatedWorkspace> {
  const rows = await tx.execute<CreateWorkspaceRow>(
    sql`select workspace_id, created from public.create_workspace(${name}, ${currency ?? null}::public.currency_code)`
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
): Promise<Membership | null> {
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
 * Finds the user's oldest membership (BR-3) with its workspace's default currency, in one query.
 *
 * @param tx - Transaction handle under RLS.
 * @param userId - The authenticated user's id.
 * @returns The membership and the currency, or `null`.
 */
export async function findOldestMembershipWithCurrency(
  tx: UserTx,
  userId: string
): Promise<CtxMembership | null> {
  const [row] = await tx
    .select({
      id: workspaceMembers.id,
      workspaceId: workspaceMembers.workspaceId,
      role: workspaceMembers.role,
      defaultCurrency: workspaces.defaultCurrency,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(eq(workspaceMembers.userId, userId))
    .orderBy(asc(workspaceMembers.createdAt), asc(workspaceMembers.id))
    .limit(1)
  return row ?? null
}

/**
 * Reads the settings of one workspace; RLS returns nothing when the caller is not a member.
 *
 * @param tx - Transaction handle under RLS.
 * @param workspaceId - The workspace id from `ctx`, never from input.
 * @returns The settings or `null`.
 */
export async function findWorkspaceSettings(
  tx: UserTx,
  workspaceId: string
): Promise<WorkspaceSettings | null> {
  const [row] = await tx
    .select({ defaultCurrency: workspaces.defaultCurrency })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1)
  return row ?? null
}

/**
 * Locks the workspace row for a settings change and reads its current default currency.
 *
 * @param tx - Transaction handle under RLS; the update policy also filters the locked row.
 * @param workspaceId - The workspace id from `ctx`, never from input.
 * @returns The current currency, or `null` when the caller may not change that row.
 */
export async function lockWorkspaceCurrency(
  tx: UserTx,
  workspaceId: string
): Promise<CurrencyCode | null> {
  const [row] = await tx
    .select({ defaultCurrency: workspaces.defaultCurrency })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .for("update")
  return row?.defaultCurrency ?? null
}

/**
 * Sets the default currency of one workspace; only that column is written.
 *
 * @param tx - Transaction handle under RLS (policy `workspaces_update_settings`).
 * @param workspaceId - The workspace id from `ctx`, never from input.
 * @param currency - The validated new currency.
 * @returns How many rows changed: 1, or 0 when RLS refused the row.
 */
export async function setWorkspaceCurrency(
  tx: UserTx,
  workspaceId: string,
  currency: CurrencyCode
): Promise<number> {
  const rows = await tx
    .update(workspaces)
    .set({ defaultCurrency: currency })
    .where(eq(workspaces.id, workspaceId))
    .returning({ id: workspaces.id })
  return rows.length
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
  scope: ContextScope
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

/** Raw row returned by the `create_workspace` SQL function. */
type CreateWorkspaceRow = { workspace_id: string; created: boolean }

/** The caller's ids, taken from `ctx`, that bound every context read. */
type ContextScope = { userId: string } & Pick<
  WorkspaceContext,
  "workspaceId" | "memberId"
>

/** The workspace and the caller's membership in it, without the derived permissions. */
type WorkspaceContextRow = Omit<WorkspaceContext, "permissions">
