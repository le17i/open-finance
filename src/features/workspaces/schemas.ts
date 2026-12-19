import { z } from "zod"
import { currencySchema, type CurrencyCode } from "@/lib/money"

/** Roles a member can hold in a workspace. */
export const roleSchema = z.enum(["owner", "admin", "viewer"])

/** Permission names checked by `can` and `requirePermission`. */
export const permissionSchema = z.enum([
  // Grouped by context, then alphabetical.
  "billing:manage",
  "family_data:read",
  "family_data:write",
  "members:manage",
  "members:read",
  "own_data:write",
  "owners:grant",
  "workspace:delete",
  "workspace:manage",
  "workspace:read",
  "workspace:settings",
])

/**
 * Input to create a workspace. The user and the workspace id are never inputs.
 * Without a currency the database uses BRL (ADR-0003, AC-2).
 */
export const createWorkspaceSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    currency: currencySchema.optional(),
  })
  .strict()

/** Input to change the default currency. Strict: a workspace id is never an input (AC-12). */
export const updateDefaultCurrencySchema = z.strictObject({
  currency: currencySchema,
})

/** The workspace settings every member can read (ADR-0003, AC-10). */
export const workspaceSettingsSchema = z.strictObject({
  defaultCurrency: currencySchema,
})

/** The caller's workspace context, as returned by the MCP tool. */
export const workspaceContextSchema = z.object({
  workspaceId: z.uuid(),
  workspaceName: z.string(),
  memberId: z.uuid(),
  role: roleSchema,
  permissions: z.array(permissionSchema),
})

export type Role = z.infer<typeof roleSchema>
export type Permission = z.infer<typeof permissionSchema>
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>
export type WorkspaceContext = z.infer<typeof workspaceContextSchema>
export type WorkspaceSettings = z.infer<typeof workspaceSettingsSchema>
export type UpdateDefaultCurrencyInput = z.infer<
  typeof updateDefaultCurrencySchema
>

/** A user's membership in a workspace, as read for building `Ctx`. */
export type Membership = {
  id: string
  workspaceId: string
  role: Role
}

/** The membership plus the workspace's default currency, read in one query for `Ctx`. */
export type CtxMembership = Membership & { defaultCurrency: CurrencyCode }

/** What creating a workspace returns: its id and whether this call made it. */
export type CreatedWorkspace = { workspaceId: string; created: boolean }
